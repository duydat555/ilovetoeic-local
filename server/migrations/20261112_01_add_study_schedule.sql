-- Phase C: study timetable (weekly plans + concrete sessions). Only adds tables; nothing existing is touched.
CREATE TABLE IF NOT EXISTS study_plans (
    id CHAR(36) NOT NULL PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    title VARCHAR(255) NOT NULL,
    goal VARCHAR(500) NOT NULL DEFAULT '',
    summary TEXT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'active',
    source VARCHAR(10) NOT NULL DEFAULT 'ai',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_study_plans_user_status (user_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS study_sessions (
    id CHAR(36) NOT NULL PRIMARY KEY,
    plan_id CHAR(36) NULL,
    user_id CHAR(36) NOT NULL,
    session_date DATE NOT NULL,
    start_time TIME NOT NULL,
    minutes INT NOT NULL,
    activity VARCHAR(20) NOT NULL,
    part TINYINT NULL,
    level TINYINT NULL,
    title VARCHAR(255) NOT NULL,
    note VARCHAR(1000) NOT NULL DEFAULT '',
    status VARCHAR(10) NOT NULL DEFAULT 'planned',
    completed_at DATETIME NULL,
    auto_completed TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_study_sessions_user_date (user_id, session_date),
    KEY idx_study_sessions_due (session_date, start_time, status),
    KEY idx_study_sessions_plan (plan_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
