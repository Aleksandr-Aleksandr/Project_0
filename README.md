# ChatAgg — агрегатор чатов

Стягивает чаты из **Telegram**, **Discord** и **почты** в единый интерфейс.
Мульти-пользовательский веб-продукт: каждый пользователь подключает свои
аккаунты, данные строго изолированы по tenant'ам.

## Стек

- **Бэкенд:** NestJS 11 + TypeScript, PostgreSQL + Prisma ORM, Socket.io (в планах Фазы 1)
- **Фронтенд:** React 19 + Vite + TanStack Query, Tailwind CSS 4
- **Интеграции:** GramJS (Telegram MTProto), discord.js (бот + OAuth2), ImapFlow + Nodemailer
- **Безопасность:** JWT в httpOnly cookie, bcrypt, AES-256-GCM для креденшелов провайдеров, rate limiting

## Структура монорепо

```
apps/server      — NestJS API
apps/web         — React SPA
packages/shared  — общие типы (UnifiedMessage, ChatDto, …)
```

## Быстрый старт

```bash
# 1. Зависимости
pnpm install

# 2. PostgreSQL (если ещё не установлен)
brew install postgresql@17
brew services start postgresql@17
/opt/homebrew/opt/postgresql@17/bin/createuser chatagg --pwprompt  # или см. ниже
/opt/homebrew/opt/postgresql@17/bin/createdb chatagg -O chatagg

# 3. Окружение
cp apps/server/.env.example apps/server/.env   # и отредактируйте секреты

# 4. Миграции
pnpm db:migrate

# 5. Запуск (два терминала)
pnpm dev:server   # API на http://localhost:3001
pnpm dev:web      # UI на http://localhost:5173
```

## Фазы разработки

| Фаза | Что готово |
|------|------------|
| **0. Каркас** ✅ | Монорепо, PostgreSQL, Prisma-схема, регистрация/вход (JWT httpOnly), UI-shell |
| **1. Почта** ✅ | IMAP/SMTP per-user, чат на отправителя, backfill всех папок + IDLE, отправка с reply-заголовками |
| **2. Discord** ✅ | OAuth2 + бот приложения, фильтр гильдий, fan-out событий, история и отправка от имени бота |
| **3–4. Полировка** ✅ | Скачивание вложений, пароль, поиск, пагинация истории, self-healing аккаунтов |
| **5. Объединение чатов** ✅ | Несколько чатов (почта, Discord, …) как одна переписка с выбором канала для ответа |
| **Telegram** | В планах: GramJS-адаптер (web-флоу подключения, backfill + realtime) — подключится к объединению автоматически |

## Объединение чатов («контакты»)

Если переписка с одним человеком идёт по почте, в Discord и (в будущем) в Telegram,
эти чаты можно объединить в одну переписку:

- в списке слева — «🔗 Объединить чаты» → отметить два и больше чатов (или один
  объединённый чат и ещё чаты, чтобы добавить в него каналы);
- общая лента показывает сообщения всех каналов в хронологическом порядке,
  бейдж провайдера — на каждом сообщении;
- в поле ответа — селектор «Ответить через»: почта / Discord / …; выбор запоминается;
- меню «⋯» в заголовке: переименовать, исключить канал, разъединить.

Сообщения остаются в своих чатах — объединение лишь группирует их (`Chat.contactId → Contact`),
поэтому ответ уходит по правильному каналу с родными для провайдера заголовками.

## Документация по API (Фаза 0)

- `GET  /api/health` — health-check
- `POST /api/auth/register` — регистрация `{ email, password, displayName? }`
- `POST /api/auth/login` — вход `{ email, password }`
- `POST /api/auth/logout` — выход (очистка cookie)
- `GET  /api/auth/me` — текущий пользователь (требует cookie)

## API объединённых чатов

Все эндпоинты требуют авторизацию; чаты и контакты чужих пользователей → 404.

- `GET  /api/chats` — список чатов; у каждого `contactId` / `contactTitle`, если он объединён
- `POST /api/contacts` — создать: `{ chatIds: string[] (≥2), title? }` → `ContactDto`
- `PATCH /api/contacts/:id` — переименовать `{ title }`
- `DELETE /api/contacts/:id` — разъединить (чаты и сообщения остаются)
- `POST /api/contacts/:id/chats` — добавить канал `{ chatId }` → `ContactDto`
- `DELETE /api/contacts/:id/chats/:chatId` — исключить канал; если остаётся один чат — контакт удаляется
- `GET  /api/contacts/:id/messages?limit&before` — общая лента всех каналов (старые → новые)
- `POST /api/contacts/:id/messages` — ответ `{ text, chatId }`, где `chatId` — канал из контакта
- `POST /api/contacts/:id/read` — сбросить непрочитанные во всех чатах контакта

`ContactDto = { id, title, chats: ChatDto[] }`. WebSocket-события (`message:new`, `chat:updated`)
не меняются — клиент сам добавляет сообщение в ленту контакта по `contactId` чата.
