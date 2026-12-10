# 📣 응원·질문판 — Live Cheer & Q Board

**QR 찍고 한 줄 남기면, 이 방 모두의 화면에 바로 떠요. 공감 ❤️을 많이 받은 글이 맨 위로 올라가요.**
Drop one line — it pops up on everyone's screen instantly. The most-loved rises to the top.

Built during **Supabase Builder Day × Devin: Seoul** (2026-12-10), in 90 minutes.

## 무엇을 하나요 (What it does)

- 💪 **응원** 또는 🙋 **질문**을 골라 한 줄(최대 140자)을 남겨요. 로그인은 필요 없어요.
- 누가 글을 올리면 **새로고침 없이** 모든 사람 화면에 바로 나타나요(Supabase Realtime).
- ❤️ **공감**은 한 글에 한 사람 한 번. 공감순으로 🥇🥈🥉가 붙어요.
- 🖥️ **무대 모드**: 큰 화면에 TOP 6 + 참여용 QR코드 + 최신 글 띠가 흘러요. (`?stage=1`로 바로 열 수 있어요)
- 🥇 **순위가 바뀌면** 카드가 미끄러지듯 자리를 바꾸고(FLIP 애니메이션) "새 1위!" 알림이 떠요.
- 👏 **실시간 반응**: 👏🔥😂❤️를 누르면 이 방 모든 화면에 이모지가 떠올라요(1초에 5번까지, 저장 안 함).
- 👀 **지금 보는 사람 수**: 이 방을 열어 둔 브라우저 수를 실시간으로 세요(Realtime Presence).
- 🙈 **발표용 숨기기**: 무대 화면에서 ✕를 누르면 그 글이 *그 기기에서만* 숨겨져요(서버 데이터는 그대로).
- 글이 3개보다 적을 때만 **'예시' 표시가 붙은 미리보기 애니메이션**이 보여요. 서버에는 저장되지 않고, 숫자에도 더해지지 않아요.
- 방 나누기: `?room=이름` (기본 `seoul`)

## Supabase features used

| Feature | How |
|---|---|
| **Database** | `posts`(글), `post_votes`(공감) 테이블 + RLS 보안 규칙 + `upvote()` 함수 |
| **Realtime** | `postgres_changes`로 새 글(INSERT)·공감 수 변화(UPDATE)를 모든 화면에 즉시 반영 |
| **Realtime Presence** | 같은 채널에서 `track()`으로 지금 이 방을 보는 사람 수를 셈 |
| **Realtime Broadcast** | 👏🔥😂❤️ 반응을 데이터베이스에 저장하지 않고 이 방의 모든 화면(무대 화면 포함)에 바로 띄움 |

스키마 전체: [`supabase/migrations/20261210103000_cheerboard_schema.sql`](supabase/migrations/20261210103000_cheerboard_schema.sql)

## 보안 (Security)

- 브라우저에는 **공개용(publishable) 키**만 들어 있어요. 이 키로 할 수 있는 일은 RLS가 정해요.
- 익명 사용자는 **읽기 + 새 글 쓰기만** 가능해요. 글 수정·삭제는 불가능해요. 글을 쓸 때 정할 수 있는 칸도 `room/kind/nickname/body`뿐이라 공감 수를 조작할 수 없어요.
- `post_votes`는 직접 읽거나 쓸 수 없어요. 공감은 `upvote()` 함수로만 할 수 있고, `(post_id, voter_id)` 기본 키가 중복 공감을 막아요.
- 글자 수(1~140자), 닉네임(20자), 방 이름 형식은 데이터베이스 제약 조건으로 검사해요.
- 글은 `textContent`로만 화면에 넣어서 글 안에 든 코드가 실행되지 않아요(XSS 방지).

한계: 공감 중복 방지는 브라우저마다 만든 무작위 ID 기준이라, 브라우저 저장소를 지우면 다시 누를 수 있어요(행사용 데모 수준).

## 실행 (Run locally)

```bash
python -m http.server 8765 --directory .
# http://localhost:8765/?room=test
```

빌드 과정이 없는 정적 사이트예요(HTML + CSS + JS, CDN의 `@supabase/supabase-js@2`, `qrcode-generator`).
