# DATelier SDK

[DATelier](https://github.com/Dushnyj/DATelier) · [Открыть редактор](https://dushnyj.github.io/DATelier/) · [Таблицы и форматы](https://github.com/Dushnyj/DATelier/blob/main/docs/library.md) · [Установка и версии](https://github.com/Dushnyj/DATelier/blob/main/docs/releases.md)

Библиотека для чтения, сравнения и изменения таблиц Scryde High Five без интерфейса редактора. Приложение передаёт байты и получает новые буферы. SDK не ищет папку игры, не отправляет файлы по сети и не записывает их на диск. Встроенная библиотека оригиналов в пакет не входит.

**[Первый запуск](#первый-запуск) · [Чтение](#чтение-и-выборка) · [Правки](#операции-и-ключи) · [Проверка](#проверка-после-обновления-клиента) · [Сборка](#сборка-и-диагностика) · [Браузер](#использование-в-браузере)**

## Первый запуск

Нужны Node.js 24+ и npm. Установите [пакет из GitHub Releases](https://github.com/Dushnyj/DATelier/releases/tag/sdk-v1.0.0) в свой проект. Пример для версии `1.0.0`. Пакет доступен как ES-модуль с типами TypeScript, точка входа — `datelier/sdk`.

```sh
npm install --save-exact https://github.com/Dushnyj/DATelier/releases/download/sdk-v1.0.0/datelier-1.0.0.tgz
```

Сохраните пример как `example.mjs`, положите рядом копию `skillgrp.dat` и выполните `node example.mjs`. Пример меняет ссылку на иконку первого уровня умения с ID 1. Путь на диске задаёт приложение, а `file` обозначает имя документа в рабочем пространстве SDK.

```js
import { readFile } from 'node:fs/promises'
import { createWorkspace, serializeRecipe, parseRecipe } from 'datelier/sdk'

const file = 'system/skillgrp.dat'
const bytes = await readFile('./skillgrp.dat')
const workspace = createWorkspace([{ path: file, bytes }])
const doc = await workspace.open(file)
const where = { skill_id: 1, skill_level: 1 }
console.log(doc.schema.keyFields, doc.select(where))

const recipe = {
  version: 1,
  operations: [{
    id: 'change-icon',
    file,
    kind: 'update',
    where,
    values: { icon: 'icon.skill0002' },
  }],
}

const { report, pinned } = await workspace.preflight(recipe)
if (!report.ok) throw new Error(JSON.stringify(report.diagnostics))
console.log(report.changes)

const saved = serializeRecipe(pinned)
const result = await workspace.build(parseRecipe(saved), { requirePinned: true })
if (!result.report.ok) throw new Error(JSON.stringify(result.report.diagnostics))
for (const output of result.outputs) console.log(output.path, output.bytes.length)
```

В оригинале из библиотеки DATelier ключи — `skill_id` и `skill_level`, исходная иконка — `icon.skill0001`. Вы увидите выбранную строку, различия и размер собранного DAT. **Файлы на диске не изменятся.** SDK проверяет структуру DAT, но не ищет текстуру в пакетах игры.

## Чтение и выборка

SDK принимает только DAT в контейнере `GamekitData413` размером до 32 МиБ. Открытые таблицы, JSON-проекты и TSV доступны в [редакторе](https://dushnyj.github.io/DATelier/), но не подходят для `workspace.open`. JSON, который читает `parseRecipe`, описывает операции, а не содержимое таблицы.

| Метод | Результат |
| --- | --- |
| `listSchemas()`, `getSchema(profile)` | Список схем или описание одной схемы: поля, ключи, ограничения числа строк |
| `createWorkspace([{ path, bytes, profile }])` | Рабочее пространство со своей копией каждого массива байтов, включая Node.js `Buffer`. Профиль необязателен |
| `await workspace.open(path)` | Снимок документа: `profile`, `schema`, `rowCount`, `container`, `crcProfile`, `sha256` |
| `doc.select(where, { offset, limit })` | Копии строк. Без аргументов выбираются все строки. Все указанные поля должны совпадать без приведения типов. Параметры выборки необязательны |
| `await workspace.compare(before, after)` | Различия двух входных файлов одной схемы по ключам. Перестановка строк сама по себе не считается изменением |
| `await workspace.roundTrip(path)` | Повторное кодирование без правок с проверкой результата. Возвращает `{ path, bytes }` |

Используйте относительные пути с `/`, например `system/skillgrp.dat`. При обращении к документу регистр важен, но два пути, отличающиеся только регистром, в одном рабочем пространстве запрещены. Для переименованного файла можно передать `profile`; он не должен противоречить известному имени.

**Типы значений.** В структурированных таблицах строка ASCF хранится как `{ text, mode: 'a' | 'u', terminated: boolean }`, FLOAT32 — как `{ bits: число }` с беззнаковым 32-битным словом, списки и кортежи — как массивы. В простых текстовых таблицах поля `id`, `text`, `mode` и `terminated` находятся на одном уровне. При смене кодировки задайте согласованные значения вручную. Поля конкретного файла смотрите в `doc.schema.fields`.

## Операции и ключи

Рецепт `{ version: 1, operations: [...] }` описывает изменения относительно **исходного снимка**. У каждой операции есть уникальный строковый `id`, путь `file`, вид `kind` и необязательное свойство `enabled`. При `enabled: false` операция остаётся в рецепте, но не требует открытия файла.

| `kind` | Что передать | Условие |
| --- | --- | --- |
| `update` | `where`, `values` | Ровно одна строка. Укажите только изменяемые поля, не меняя ключ |
| `add` | `values` | Полная новая строка с уникальным ключом, `schema.canResize === true` |
| `delete` | `where` | Ровно одна строка, `schema.canResize === true` |

- Для `skillname` ключ — `id` и `level`, для `skillgrp` — `skill_id` и `skill_level`. Выбрать все уровни по одному ID можно, изменить одной операцией — нет.
- Пустое условие или пустой набор значений недопустимы. Объединяйте правки одной строки в один `update`, иначе получите `CONFLICT`. Новые строки добавляются в конец в порядке рецепта.
- Виртуальные поля (`virtual`) нельзя использовать в условиях или записывать. Если схема содержит такие поля, `compare` возвращает ошибку `UNSTABLE_KEY`, а не сопоставляет строки по позиции.

## Проверка после обновления клиента

1. Вызовите `workspace.preflight(recipe)`. Метод не меняет исходный рецепт. В `report.changes` проверьте `before`, `after` и `fields`. Если `report.ok` равен `false`, исправьте ошибки до сохранения.
2. Сохраните `serializeRecipe(pinned)`. Для активных операций успешно проверенного файла `expected` содержит путь, вид операции, профиль, SHA-256, условие отбора и исходную строку. Для `add` вместо строки сохраняется `null`.
3. После обновления игры создайте **новое** рабочее пространство с актуальными байтами. Передайте результат `parseRecipe(saved)` в `workspace.preview(recipe, { requirePinned: true })`. Этот вызов возвращает отчёт без сборки.
4. Если изменились байты файла, но целевая запись по-прежнему совпадает, SDK выдаёт предупреждение `SOURCE_CHANGED`. Оно не блокирует сборку. Просмотрите предупреждения до выдачи результата пользователю.

Если запись исчезла, стала неоднозначной, изменилась или добавляемый ключ уже занят, файл не собирается. Сверьте изменения вручную, подготовьте для новой цели операцию без старого `expected` и снова вызовите `preflight`. Правка без привязки при `requirePinned: true` даёт `PIN_REQUIRED`. Это относится и к операциям, которые были отключены при первой проверке и теперь включены без привязки.

## Сборка и диагностика

`workspace.build(recipe, options)` возвращает `{ report, outputs }`. Каждый элемент `outputs` содержит относительный путь `path` и новые байты `bytes` (`Uint8Array`).

| Режим | Что произойдёт при ошибке в одном из файлов |
| --- | --- |
| `mode: 'atomic'` (по умолчанию) | `outputs` будет пустым для всего рецепта |
| `mode: 'independent'` | Весь проблемный файл исключается, остальные результаты доступны в `outputs` |
| `for await (const part of workspace.buildEach(recipe, { requirePinned: true }))` | Отдельный результат на файл в порядке первого упоминания |

Каждая сборка начинается с исходных байтов. SDK открывает результат повторно и сверяет профиль, вариант CRC, число, порядок и значения строк. Атомарность касается только возврата буферов: подтверждение и запись на диск выполняет приложение.

**Обработка ошибок:**

- `report.ok` означает отсутствие ошибок, но не отсутствие предупреждений. Элементы `report.diagnostics` содержат `code`, `stage`, `file`, `operation`, `severity` и `message`. Неприменимые `file` и `operation` равны `null`.
- `AMBIGUOUS_TARGET` — уточните условия до единственной строки. `READ_ONLY_FIELD` — уберите ключ из изменяемых полей. `FIXED_ROWS` — используйте изменение существующих записей вместо добавления или удаления.
- Неверный путь, некорректный JSON или структура рецепта, а также ошибки отдельных вызовов `open`, `select`, `compare` и `roundTrip` могут привести к исключению. В `catch` проверьте `isSdkError(error)` перед чтением `error.diagnostic`.

## Использование в браузере

В приложении со сборщиком импортируйте `datelier/sdk`. Если сборщика нет, разместите `sdk.js` рядом с вашим модулем и замените путь импорта на `./sdk.js`. Нужен безопасный контекст (HTTPS или localhost), `crypto.subtle`, `File`, `structuredClone`, `CompressionStream` и `DecompressionStream`.

Пример принимает массив `{ path, file }`, где `file` — браузерный `File`, а `path` совпадает с путём в ранее проверенном рецепте. Приложение само выбирает файлы и решает, нужно ли предлагать результат для скачивания.

```js
import { createWorkspace, parseRecipe } from 'datelier/sdk'

export async function buildSelection(selected, savedRecipe) {
  const files = await Promise.all(selected.map(async ({ path, file }) => ({
    path, bytes: new Uint8Array(await file.arrayBuffer()),
  })))
  const workspace = createWorkspace(files)
  const recipe = parseRecipe(savedRecipe)
  const report = await workspace.preview(recipe, { requirePinned: true })
  if (!report.ok || report.diagnostics.some(d => d.severity === 'warning')) {
    return { report, outputs: [] }
  }
  return workspace.build(recipe, { mode: 'atomic', requirePinned: true })
}
```

В этом примере приложение останавливается и при предупреждении: сначала покажите пользователю, какие файлы изменились. Сам SDK позволяет собрать файлы с предупреждением.

[Установка и проверка архива](https://github.com/Dushnyj/DATelier/blob/main/docs/releases.md) · [Исходный контракт TypeScript](https://github.com/Dushnyj/DATelier/blob/main/src/sdk.ts) · [Пример интеграции в ProAtHome](https://github.com/Dushnyj/ProAtHome/blob/main/docs/sdk.md)
