-- Cache vĩnh viễn từ vựng/cụm từ AI gợi ý cho từng câu luyện nghe (Shadowing).
CREATE TABLE IF NOT EXISTS listening_sentence_vocab (
    sentence_id VARCHAR(100) NOT NULL PRIMARY KEY,
    items JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
