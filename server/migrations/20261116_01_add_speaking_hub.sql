-- Speaking Hub (phase 0+1): sessions, spaced-repetition review items and per-sound statistics.
-- Only adds tables; nothing existing is touched. See docs/agents/speaking-hub.md.
CREATE TABLE IF NOT EXISTS speaking_sessions (
    id CHAR(36) NOT NULL PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    kind VARCHAR(12) NOT NULL DEFAULT 'talk',
    ref VARCHAR(80) NOT NULL DEFAULT '',
    started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    duration_s INT NOT NULL DEFAULT 0,
    turns INT NOT NULL DEFAULT 0,
    score TINYINT NULL,
    stars TINYINT NULL,
    report JSON NULL,
    conversation_id CHAR(36) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_speaking_sessions_user_created (user_id, created_at),
    CONSTRAINT fk_speaking_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS speaking_review_items (
    id CHAR(36) NOT NULL PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    session_id CHAR(36) NULL,
    kind VARCHAR(10) NOT NULL,
    front TEXT NOT NULL,
    back TEXT NOT NULL,
    example TEXT NULL,
    audio_text TEXT NULL,
    ease FLOAT NOT NULL DEFAULT 2.5,
    interval_days INT NOT NULL DEFAULT 0,
    reps INT NOT NULL DEFAULT 0,
    lapses INT NOT NULL DEFAULT 0,
    due_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_reviewed_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- key length: 144 (user_id) + 40 (kind) + 480 (front prefix) = 664 bytes, well under 3072
    UNIQUE KEY uq_speaking_review_front (user_id, kind, front(120)),
    KEY idx_speaking_review_due (user_id, due_at),
    CONSTRAINT fk_speaking_review_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS speaking_phoneme_stats (
    user_id CHAR(36) NOT NULL,
    phoneme VARCHAR(8) NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    errors INT NOT NULL DEFAULT 0,
    last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, phoneme),
    CONSTRAINT fk_speaking_phoneme_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
