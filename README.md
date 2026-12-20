# Хана — голосовой репетитор английского для детей 6–11 лет

Статический сайт (`public/`) + серверная функция Netlify (`/api/chat`), которая ходит в Claude API.
Ключ API хранится только на сервере, в переменной окружения `ANTHROPIC_API_KEY`.

## Структура

```
hana-site/
├── netlify.toml
├── README.md
├── .gitignore
├── netlify/
│   └── functions/
│       └── chat.mjs
└── public/
    ├── index.html
    ├── app.js
    ├── styles.css
    ├── hana-core.js
    ├── hana-system-prompt.md
    └── assets/
        ├── hana-idle.webp
        └── hana-talk.webp
```

## Переменные окружения (Netlify → Site configuration → Environment variables)

| Имя | Обязательно | Что это |
|---|---|---|
| `ANTHROPIC_API_KEY` | да | ключ Claude API |
| `HANA_MODEL` | нет | модель, по умолчанию `claude-sonnet-5-5` |
| `ALLOWED_ORIGIN` | нет | адрес сайта, например `https://hana.netlify.app`, чтобы функцию нельзя было вызывать с чужих сайтов |

После добавления или смены переменной нужен новый деплой: Deploys → Trigger deploy → Deploy site.

## Проверка перед загрузкой

```
bash check.sh
```
