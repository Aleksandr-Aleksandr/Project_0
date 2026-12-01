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
| **1. Telegram** | Web-флоу подключения (телефон → код → 2FA), GramJS-адаптер, backfill + realtime, отправка |
| **2. Discord** | OAuth2 + бот приложения, фильтр гильдий, fan-out событий, история и отправка |
| **3. Почта** | IMAP/SMTP per-user, треды → чаты, IDLE, вложения |
| **4. Полировка** | Поиск, бейджи непрочитанных, виртуализация лент |

## Документация по API (Фаза 0)

- `GET  /api/health` — health-check
- `POST /api/auth/register` — регистрация `{ email, password, displayName? }`
- `POST /api/auth/login` — вход `{ email, password }`
- `POST /api/auth/logout` — выход (очистка cookie)
- `GET  /api/auth/me` — текущий пользователь (требует cookie)
