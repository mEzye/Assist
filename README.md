# Assist

Дошки для щоденних справ, таймлайн і Markdown-замітки. Сайт і фонові завдання працюють на одному сервері.

![Дошки, таймлайн і замітки в Assist](assets/demo.gif)

## Локальний запуск

Потрібен Node.js 22 або новіший.

```sh
npm ci
npm run build
npm run server
```

Відкрий `http://localhost:3000` і створи акаунт за поштою та паролем. Пошта слугує іменем для входу. Браузер зберігає сесію на 30 днів і може зберегти пароль у своєму менеджері. Акаунти, дошки й сесії локального сервера зберігаються у `.data/`. Можна вказати іншу папку через `ASSIST_DATA_DIR`.

Для входу через Google зареєструй URI `http://localhost:3000/auth/google/callback`, запиши OAuth ID і секрет у `.env` та запусти `node --env-file=.env --import tsx server/index.ts`. Задай `APP_URL=http://localhost:3000` у цьому файлі.

Для змін фронтенду запускай API з `PORT=3001` і `APP_URL=http://localhost:3000`, а Vite — через `npm run dev` в окремому терміналі.

## Постійний сервер

1. Скопіюй `.env.example` у `.env` і задай HTTPS-адресу, випадковий `APP_SECRET` та пароль PostgreSQL. Використовуй зашифрований диск і резервні копії для даних сервера.
2. Для входу через Google створи OAuth-клієнт вебзастосунку в Google Cloud і зареєструй перенаправлення на `/auth/google/callback` на своєму домені.
3. Якщо потрібні нагадування в браузері, згенеруй ключі Web Push через `npx web-push generate-vapid-keys` і заповни змінні `VAPID_*`.
4. Запусти `docker compose up -d --build`. Налаштуй HTTPS-проксі до порту 3000. Запускай один екземпляр застосунку. Фонові завдання запускаються разом із ним.

## Obsidian

Виконай `npm run build:obsidian`. Скопіюй файли з `dist/obsidian` у папку `.obsidian/plugins/assist-sync` свого vault та увімкни плагін. У налаштуваннях Assist створи код прив’язки для вибраної дошки. У плагіні введи HTTPS-адресу Assist, код і шлях до папки заміток у vault. Резервна копія папки допоможе перевірити першу синхронізацію на твоїх файлах.

## Перевірки

```sh
npm run typecheck
npm run build
npm run build:obsidian
node --check obsidian/main.js
```
