-- Sample notifications (short, very long, read and unread) for the LOCAL test account.
-- Usage: mysql --default-character-set=utf8mb4 ... after  SET @uid = '<user id>';  (utf8mb4 is required or Vietnamese text is garbled)
INSERT INTO user_notifications (id, user_id, type, title, message, action_url, dedupe_key, read_at, created_at) VALUES
 (UUID(), @uid, 'system', 'Chào mừng', 'Ok', NULL, 'seed-n1', NULL, NOW()),
 (UUID(), @uid, 'system', 'Thông báo có tiêu đề rất dài để thử xem danh sách thông báo có xuống dòng gọn gàng và không đẩy nút đọc hết ra ngoài', 'Nội dung thông báo cũng rất dài: nhắc bạn hoàn thành mục tiêu học hôm nay, xem lại các câu sai ở Part 5 và Part 6, làm thêm một lượt luyện nghe và ôn từ vựng trước khi kết thúc ngày học của mình để giữ chuỗi ngày học liên tiếp.', '/(tabs)/practice', 'seed-n2', NULL, NOW() - INTERVAL 1 HOUR),
 (UUID(), @uid, 'system', 'Đã đọc: kết quả thi thử', 'Bạn đạt 640 điểm ở lượt thi thử gần nhất.', '/history', 'seed-n3', NOW(), NOW() - INTERVAL 1 DAY),
 (UUID(), @uid, 'system', 'Nhắc học', 'Đến giờ học theo lịch của bạn.', '/schedule', 'seed-n4', NULL, NOW() - INTERVAL 2 DAY)
ON DUPLICATE KEY UPDATE title = VALUES(title);
