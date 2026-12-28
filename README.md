<h1 align="center">
  <img src="public/logo.svg" width="64" height="64" alt=""><br>
  DATelier
</h1>

<p align="center">
  <strong>Редактор DAT-файлов Lineage II для Scryde High Five</strong><br>
  Поиск записей, сравнение таблиц и перенос правок прямо в браузере.
</p>

<p align="center">
  <a href="https://dushnyj.github.io/DATelier/"><strong>Открыть DATelier →</strong></a>
  &nbsp;·&nbsp; <a href="docs/library.md">Справочник таблиц</a>
  &nbsp;·&nbsp; <a href="docs/sdk.md">SDK</a>
  &nbsp;·&nbsp; <a href="https://github.com/Dushnyj/DATelier/issues">Сообщить об ошибке</a>
</p>

![SystemMsg в DATelier: список сообщений, параметры и предпросмотр в игре](docs/desktop.png)

## Попробовать без файлов игры

1. Откройте [DATelier](https://dushnyj.github.io/DATelier/) и нажмите **Создать документ**.
2. Выберите **Из оригинала**, найдите `systemmsg-ru.dat` и создайте документ.
3. Найдите сообщение по ID или фрагменту текста. Измените цвет или расположение на экране и проверьте результат в предпросмотре.
4. Нажмите **Скачать**. Чтобы продолжить работу позже, сохраните документ до закрытия вкладки.

**Есть свой DAT?** Перетащите его в окно или нажмите **Открыть локальный DAT**. Редактор читает файл на вашем устройстве и предлагает скачать результат под исходным именем. Файл на диске не перезаписывается.

<details>
<summary><strong>Ещё три экрана:</strong> начало работы, создание документа и мобильный вид</summary>

![Выбор между локальным DAT и созданием документа](docs/catalog.png)

![Создание документа из оригинала или пустой таблицы](docs/create.png)

<p align="center"><img src="docs/mobile.png" width="320" alt="Редактор системных сообщений на телефоне"></p>

</details>

## Что можно редактировать

В библиотеке **78 файлов и 52 схемы**: 26 таблиц в двух языковых версиях и 26 общих. Основной профиль — **Scryde High Five** (`GamekitData413`). Совпадение имени файла из другой сборки не гарантирует, что его структура подойдёт.

| Задача | С чего начать |
| --- | --- |
| Изменить сообщение, название или описание | [Таблицы по языкам](docs/library.md#таблицы-по-языкам) — например, `systemmsg-ru.dat` и `skillname-e.dat` |
| Найти параметры умения или предмета | [Общие таблицы](docs/library.md#общие-таблицы) — например, `skillgrp.dat` |
| Вернуть свои изменения после обновления клиента | Откройте **новый** DAT как рабочий файл, нажмите **Сравнить** и укажите прежнюю версию как [источник правок](docs/library.md#сравнение-и-перенос) |
| Перенести таблицу в другой инструмент | [Форматы файлов](docs/library.md#форматы-файлов) — DAT, двоичные таблицы, JSON, TXT и TSV |

<details>
<summary><strong>Горячие клавиши</strong></summary>

| Сочетание | Действие |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>O</kbd> | Открыть файл |
| <kbd>Ctrl</kbd> + <kbd>P</kbd> | Выбрать документ |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Перейти к поиску |
| <kbd>Ctrl</kbd> + <kbd>S</kbd> | Скачать документ |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Ctrl</kbd> + <kbd>Y</kbd> | Отменить или повторить правку |

</details>

## DATelier SDK

Для чтения, проверки и изменения DAT из кода используйте `datelier/sdk`. Вы передаёте библиотеке имя файла и байты, а полученный результат сохраняете сами. Для работы SDK не нужны React и встроенные оригиналы редактора.

[Первый пример](docs/sdk.md#первый-запуск) · [Установка и обновление](docs/releases.md) · [Релизы на GitHub](https://github.com/Dushnyj/DATelier/releases)

## Локальный запуск

Для сборки нужны **Node.js 24+** и **npm**. Копия клиента не требуется.

```sh
git clone https://github.com/Dushnyj/DATelier.git
cd DATelier
npm ci
npm run build
npm run start
```

Откройте адрес с путём `/DATelier/`, который выведет сервер. Напрямую через `file://` редактор не запускается. В Windows после `npm ci` вместо двух последних команд можно использовать [Start-DATelier.cmd](Start-DATelier.cmd).

<details>
<summary><strong>Разработка и проверка сборки</strong></summary>

| Команда | Результат |
| --- | --- |
| `npm run dev` | Локальный сервер разработки |
| `npm run check` | Тесты, сборка сайта и SDK, проверка установки SDK и браузерные сценарии |
| `npm run verify:sdk` | Чтение, пересборка и повторное открытие всех 78 DAT через SDK |
| `npm run pack:sdk` | Архив SDK в `sdk-dist/` |

Для браузерных тестов в Windows нужен Chrome, в Linux — Chromium (`npx playwright install --with-deps chromium`).

[Сборки и проверки в GitHub Actions](https://github.com/Dushnyj/DATelier/actions/workflows/pages.yml)

</details>

---

**Другие инструменты** · [UTX Engine](https://github.com/Dushnyj/UTXEngine) для текстур · [Pro at Home](https://github.com/Dushnyj/ProAtHome) для настройки интерфейса игры

DATelier — независимый проект, а не официальный сервис Scryde. Значок GitHub: [Octicons](https://github.com/primer/octicons/blob/main/icons/mark-github-16.svg) · [Лицензия MIT](public/licenses/github-octicons.txt).
