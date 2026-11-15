"""Practice prompts for the AI Speaking and Writing mock exam (modelled on the TOEIC Speaking and Writing tasks).

`kind` groups them for the UI. `seconds` is the answer time limit for speaking; `minutes` the suggested time for writing.
"""
from __future__ import annotations

from typing import Dict, List, Optional

PROMPTS: List[Dict] = [
    # ---- Speaking: read a text aloud (scored on pronunciation and on how much of the text was read)
    {"id": "ra-1", "skill": "speaking", "kind": "read_aloud", "seconds": 30,
     "title": "Đọc to: thông báo công ty",
     "text": "Attention all employees. The annual safety training will take place next Thursday at two o'clock in the main conference room. Please bring your identification badge and sign the attendance sheet at the door. Refreshments will be served after the session."},
    {"id": "ra-2", "skill": "speaking", "kind": "read_aloud", "seconds": 30,
     "title": "Đọc to: quảng cáo cửa hàng",
     "text": "Welcome to Grandview Electronics, your local source for quality laptops, phones, and accessories. This week only, every customer receives a free carrying case with any purchase over two hundred dollars. Our friendly staff is ready to help you find the perfect product."},
    {"id": "ra-3", "skill": "speaking", "kind": "read_aloud", "seconds": 30,
     "title": "Đọc to: thông báo sân bay",
     "text": "Ladies and gentlemen, flight three one seven to Singapore has been delayed due to bad weather. We expect to begin boarding in approximately forty minutes. Passengers are advised to stay near the gate and listen for further announcements. We apologize for any inconvenience."},
    # ---- Speaking: answer a question
    {"id": "rs-1", "skill": "speaking", "kind": "respond", "seconds": 45,
     "title": "Trả lời: một ngày làm việc",
     "text": "Describe your typical working or studying day. What do you usually do in the morning and in the afternoon?"},
    {"id": "rs-2", "skill": "speaking", "kind": "respond", "seconds": 45,
     "title": "Trả lời: đi lại",
     "text": "How do you usually travel to work or school? Explain why you prefer this way of travelling."},
    {"id": "rs-3", "skill": "speaking", "kind": "respond", "seconds": 45,
     "title": "Trả lời: làm việc nhóm",
     "text": "Talk about a time when you worked in a team. What was your role, and what did you learn from the experience?"},
    {"id": "rs-4", "skill": "speaking", "kind": "respond", "seconds": 45,
     "title": "Trả lời: mua sắm trực tuyến",
     "text": "Do you prefer shopping online or in a store? Give reasons and an example to support your answer."},
    # ---- Speaking: express an opinion
    {"id": "op-1", "skill": "speaking", "kind": "opinion", "seconds": 60,
     "title": "Ý kiến: làm việc từ xa",
     "text": "Some people think employees should be allowed to work from home every day. Others think they should work in the office. What is your opinion? Give reasons and examples."},
    {"id": "op-2", "skill": "speaking", "kind": "opinion", "seconds": 60,
     "title": "Ý kiến: học ngoại ngữ",
     "text": "Is it better to learn a foreign language in a classroom or by using online apps? Explain your opinion with reasons and examples."},
    # ---- Writing: reply to an email
    {"id": "em-1", "skill": "writing", "kind": "email", "minutes": 10,
     "title": "Viết email: đơn hàng bị hỏng",
     "text": "Read the email and write a reply (at least 60 words).\n\nFrom: Daniel Lee\nSubject: Damaged order\n\nI ordered a desk lamp two weeks ago. It arrived yesterday, but the base is broken. I need it for my office before the end of the month. What can you do to solve this problem?"},
    {"id": "em-2", "skill": "writing", "kind": "email", "minutes": 10,
     "title": "Viết email: đổi lịch họp",
     "text": "Read the email and write a reply (at least 60 words).\n\nFrom: Maria Gomez\nSubject: Tomorrow's meeting\n\nI am afraid I cannot attend the project meeting tomorrow morning because of a client visit. Could we move it to another day this week? Please let me know which times suit you and the rest of the team."},
    {"id": "em-3", "skill": "writing", "kind": "email", "minutes": 10,
     "title": "Viết email: hỏi về việc làm",
     "text": "Read the email and write a reply (at least 60 words).\n\nFrom: Kenji Sato\nSubject: Sales assistant position\n\nI saw your advertisement for a sales assistant. Could you tell me about the working hours, the salary range, and how to apply? I have two years of experience in retail."},
    # ---- Writing: opinion essay
    {"id": "es-1", "skill": "writing", "kind": "essay", "minutes": 20,
     "title": "Viết luận: giờ làm linh hoạt",
     "text": "Do you agree or disagree: companies should let employees choose their own working hours. Give reasons and examples to support your opinion (at least 120 words)."},
    {"id": "es-2", "skill": "writing", "kind": "essay", "minutes": 20,
     "title": "Viết luận: học trực tuyến",
     "text": "Some people say that online courses will replace classrooms in the future. Do you agree or disagree? Support your opinion with reasons and examples (at least 120 words)."},
]

_BY_ID = {p["id"]: p for p in PROMPTS}
MIN_WORDS = {"email": 25, "essay": 50}


def get_prompt(prompt_id: str) -> Optional[Dict]:
    return _BY_ID.get(prompt_id)
