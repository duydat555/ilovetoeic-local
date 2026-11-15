-- Admin AI Content Studio: draft projects (transcribed audio/video, generated questions). Only adds one table.
-- Back up the database before applying (see docs/agents/database.md).

CREATE TABLE IF NOT EXISTS studio_projects (
    id CHAR(36) NOT NULL,
    created_by CHAR(36) NOT NULL,
    kind ENUM('listening', 'questions') NOT NULL,
    title VARCHAR(255) NOT NULL,
    status ENUM('processing', 'ready', 'failed', 'published') NOT NULL DEFAULT 'processing',
    progress TINYINT UNSIGNED NOT NULL DEFAULT 0,
    error VARCHAR(500) NULL,
    media_path VARCHAR(500) NULL,
    media_type ENUM('audio', 'video') NULL,
    duration_seconds FLOAT NULL,
    data LONGTEXT NULL,
    published_ref VARCHAR(100) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_studio_projects_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_studio_projects_user_updated (created_by, updated_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
