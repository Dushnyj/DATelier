<p align="center">
  <img src="public/logo.svg" width="68" height="68" alt="Логотип DATelier">
</p>

<h1 align="center">DATelier</h1>

<p align="center">
  <strong>Браузерный редактор DAT-файлов Scryde High Five</strong><br>
  78 файлов · 52 схемы · RU / EN
</p>

<p align="center">
  <a href="https://dushnyj.github.io/DATelier/"><strong>Открыть редактор ↗</strong></a>
  · <a href="docs/library.md">Таблицы и форматы</a>
  · <a href="docs/sdk.md">SDK</a>
  · <a href="docs/releases.md">Релизы</a>
  · <a href="docs/verification.md">Проверки</a>
</p>

![Редактор DATelier с открытым локальным systemmsg-ru.dat](docs/desktop.png)

Откройте DAT в браузере, сравните две версии таблицы и скачайте результат под исходным именем. Устанавливать редактор не нужно. Ваши файлы не загружаются на сервер. Правки хранятся в памяти вкладки до скачивания или перезагрузки.

## Начало работы

1. **Есть файл** — перетащите его в окно [редактора](https://dushnyj.github.io/DATelier/) или нажмите **Открыть локальный DAT**. Если подходят несколько схем, выберите нужную в диалоге.
2. **Нет файла** — нажмите **Создать документ**, найдите таблицу по имени и выберите **Из оригинала** или **Пустая таблица**. Встроенный оригинал загрузится только после подтверждения.
3. Измените запись. Для переноса правок из другого файла нажмите **Сравнить**, укажите источник и отметьте поля, которые хотите перенести. Источник не меняется.
4. Нажмите **Скачать**. Перед заменой файла в клиенте сохраните резервную копию.

<details>
<summary>Стартовый экран, библиотека и мобильный редактор</summary>

![Стартовый экран: прямое открытие файла и создание документа](docs/catalog.png)

![Окно создания документа из оригинала или пустой таблицы](docs/create.png)

<img src="docs/mobile.png" width="320" alt="Редактор системных сообщений на телефоне">

</details>

## Поддержка файлов

Профиль: **Scryde High Five — `GamekitData413`**. Редактор открывает DAT этого профиля и двоичные таблицы без контейнера. Для продолжения работы можно использовать JSON, для обмена с табличным редактором — TXT или TSV. Поддержка других хроник и сборок не заявлена.

| Задача | Где искать |
| --- | --- |
| Найти файл, схему, ограничения и примеры редактирования | [Справочник таблиц](docs/library.md) |
| Проверить совместимость и обратное сохранение | [Результаты проверок](docs/verification.md) |
| Читать и менять DAT из кода без React | [API SDK](docs/sdk.md) · [Установка и обновление](docs/releases.md) · [Аудит](docs/sdk-audit.md) |
| Разобраться в исходном коде и локальных образцах | [Разработка](docs/development.md) |

### Горячие клавиши

| Сочетание | Действие |
| --- | --- |
| `Ctrl + O` | Открыть файл |
| `Ctrl + P` | Выбрать документ |
| `Ctrl + K` | Поиск |
| `Ctrl + S` | Скачать документ |
| `Ctrl + Z` / `Ctrl + Y` | Отменить / повторить изменение |

## Локальный запуск

В подготовленной папке Windows можно запустить [Start-DATelier.cmd](Start-DATelier.cmd). Для установки из репозитория понадобится **Node.js 24+** и npm.

```sh
git clone https://github.com/Dushnyj/DATelier.git
cd DATelier
npm ci
npm run build
npm run start
```

Собранная версия откроется по адресу `/DATelier/` локального сервера. Для разработки используйте `npm run dev`. Не открывайте `dist/index.html` напрямую через `file://`.

### Проверки

Используйте Node.js 24+. Для браузерных тестов в Windows нужен Chrome, в Linux — Chromium (`npx playwright install --with-deps chromium`).

```sh
npm run check
npm run test:sdk-package
```

Сборка веб-редактора: [GitHub Actions](https://github.com/Dushnyj/DATelier/actions/workflows/pages.yml). Пакет для приложений: [GitHub Releases](https://github.com/Dushnyj/DATelier/releases).

## Связанные проекты

[UTXEngine](https://github.com/Dushnyj/UTXEngine) — текстуры игровых пакетов. [ProAtHome](https://github.com/Dushnyj/ProAtHome) — настройка интерфейса клиента с помощью обоих SDK.

---

DATelier — независимый проект, не являющийся официальным сервисом Scryde. Иконка GitHub: [Octicons](https://github.com/primer/octicons/blob/main/icons/mark-github-16.svg), [MIT](public/licenses/github-octicons.txt).
