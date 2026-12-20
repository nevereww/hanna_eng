#!/usr/bin/env bash
# Проверяет, что все нужные файлы на месте, перед загрузкой на GitHub
cd "$(dirname "$0")"
missing=0
for f in netlify.toml netlify/functions/chat.mjs public/index.html public/app.js \
         public/styles.css public/hana-core.js public/hana-system-prompt.md \
         public/assets/hana-idle.webp public/assets/hana-talk.webp; do
  if [ -s "$f" ]; then echo "OK      $f"; else echo "НЕТ     $f"; missing=1; fi
done
if [ $missing = 1 ]; then
  echo; echo "Не хватает файлов — скопируйте их из старого hana-site.zip (см. ИНСТРУКЦИЯ.txt)."; exit 1
fi
echo; echo "Всё на месте, можно загружать."
