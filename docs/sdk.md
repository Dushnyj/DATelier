# DATelier SDK · Scryde High Five / GamekitData413

[Установка и выпуск SDK](https://github.com/Dushnyj/DATelier/blob/main/docs/releases.md) · [Все версии](https://github.com/Dushnyj/DATelier/releases)

ESM для Node.js ≥ 24 и современных браузеров. Вход — явно переданные DAT, результат — байты в памяти. Не ищет клиент, не записывает файлы, не использует интерфейс сайта, сеть или встроенную библиотеку DAT. Редактор и SDK используют одни кодеки и схемы.

Из репозитория после обычного `npm ci`: `npm run pack:sdk`. В другом проекте: `npm install /path/to/sdk-dist/datelier-1.0.0.tgz`. Готовая сборка также доступна в [GitHub Releases](https://github.com/Dushnyj/DATelier/releases). Публикация в npm не требуется. Экспорт — `datelier/sdk`. Каталог `sdk-dist` генерируется заново при сборке.

```js
import { readFile } from 'node:fs/promises'
import { createWorkspace, serializeRecipe, parseRecipe } from 'datelier/sdk'

const file = 'system/skillgrp.dat'
const workspace = createWorkspace([{ path: file, bytes: await readFile(file) }])
const doc = await workspace.open(file)
console.log(doc.schema.keyFields, doc.select({ skill_id: 1086 }, { limit: 3 }))

const recipe = {
  version: 1,
  operations: [{
    id: 'skill-1086-1', file, kind: 'update',
    where: { skill_id: 1086, skill_level: 1 },
    values: { is_debuff: 1 },
  }],
}
const { report, pinned } = await workspace.preflight(recipe)
if (!report.ok) throw Error(JSON.stringify(report.diagnostics))
console.log(report.changes)
const saved = serializeRecipe(pinned) // сохранить после проверки изменений
const result = await workspace.build(parseRecipe(saved), { mode: 'atomic', requirePinned: true })
if (!result.report.ok) throw Error(JSON.stringify(result.report.diagnostics))
for (const output of result.outputs) console.log(output.path, output.bytes.length)
```

## Браузер и адаптер ProAtHome

Браузерная точка входа — тот же `datelier/sdk` при сборке приложения или импорт локального `./sdk.js` из `sdk-dist` без сборщика. Нужен безопасный контекст (HTTPS или localhost), `crypto.subtle`, `File`, `structuredClone`, `CompressionStream` и `DecompressionStream`. SDK не обращается к файловой системе, DOM или API ProAtHome.

```js
import { createWorkspace, parseRecipe } from 'datelier/sdk'

// Файлы выбраны пользователем. Пути заданы хостом и совпадают с путями рецепта.
export async function buildSelection(selected, savedRecipe) {
  const files = await Promise.all(selected.map(async ({ path, file }) => ({
    path, bytes: new Uint8Array(await file.arrayBuffer()),
  })))
  const workspace = createWorkspace(files)
  const recipe = parseRecipe(savedRecipe)
  const report = await workspace.preview(recipe, { requirePinned: true })
  if (!report.ok) return { report, outputs: [] }
  return workspace.build(recipe, { mode: 'atomic', requirePinned: true })
}
```

Проверено в изолированном Chrome через Playwright: автономный ESM без приложения, реальный DAT, preflight, перенос рецепта через JSON, сборка и открытие результата. Тест перехватывает все запросы локально и разрешает только пустую страницу, модуль и фикстуру. Это проверка браузерного SDK, а не работающего адаптера внутри ProAtHome. Выбор файлов, подтверждение изменений, хранение рецептов и выдача буферов остаются задачей хоста. Другие браузеры и запуск внутри ProAtHome отдельно не проверялись.

## Вход и выборка

- `createWorkspace([{path,bytes,profile?}])` копирует байты, включая Node Buffer. Относительные пути с `/` сохраняют регистр; абсолютные пути, неоднозначные имена и дубли без учёта регистра отвергаются. Для переименованного DAT можно явно задать профиль; конфликт с известным именем отклоняется. Только физический GamekitData413, не JSON/TSV, открытый DAT или другие контейнеры.
- `listSchemas()`, `getSchema(profile)` и `doc.schema` дают имена и типы полей, ключи, фиксированное число строк и возможность изменения размера. `doc` также содержит `profile`, `sha256`, `rowCount`, `container` и фактический `crcProfile` (включая вариант Lineage2Ver413 внутри GamekitData413).
- `doc.select(where?, {offset?,limit?}?)` возвращает отдельные копии строк. Условия объединены через И, без приведения типов. Для чтения можно опустить фильтр. Номер строки и виртуальные ordinal/occurrence не используются как селектор. У SkillName ключ `id + level`, у SkillGrp — `skill_id + skill_level`.
- Значения — физические данные: для ASCF объект `{text,mode:'a'|'u',terminated:boolean}`, для FLOAT32 — `{bits:uint32}`, для списков и кортежей — массивы. У ID/ASCF поля `id,text,mode,terminated` расположены на одном уровне. Меняя кодировку или зависимые поля, передайте согласованные значения явно. Скрытые поля других версий SystemMsg недоступны.

## Рецепт и совместимость

`Recipe` v1 содержит массив `operations` с уникальными строковыми `id`. Каждая задаёт `file`, `kind` и при необходимости `enabled` (по умолчанию true).

| kind | Поля | Условие |
| --- | --- | --- |
| update | where, values | Одно совпадение, меняются только переданные неключевые поля |
| delete | where | Одно совпадение в таблице с canResize |
| add | values | Полная строка с новым физическим ключом в таблице с canResize |

Селектор и набор изменений не могут быть пустыми. Все цели ищутся в исходном снимке, а не в промежуточных правках. Два действия над одной строкой конфликтуют: объедините поля в одном update. Добавления идут в конец в порядке рецепта.

- `preflight(recipe)` возвращает `{report,pinned}`. Исходный рецепт не мутирует. Успешные активные операции валидного файла получают `expected` с путём, видом операции, SHA-256 исходника, профилем, селектором и полной строкой до изменения (для add — отсутствие записи). Отключённые операции сохраняются, но не открывают DAT и не получают привязку.
- После обновления клиента создайте новое рабочее пространство и вызовите `preview(savedRecipe,{requirePinned:true})`. Изменившиеся байты при прежней цели дают предупреждение SOURCE_CHANGED. Исчезновение, неоднозначность, смена цели или появление добавляемой строки блокируют файл. Старая привязка никогда не заменяется автоматически: после проверки создайте операцию заново без expected и явно вызовите preflight.
- `preview` возвращает отчёт без экспорта. `report.changes` — рассчитанные изменения с `file,operation,before,after,fields`, а не подтверждение записи. `compare(beforePath,afterPath)` отдельно сравнивает два входных документа одной схемы по ключам. Перестановка строк сама по себе не считается изменением полей. Для виртуальных ключей сравнение документов отклоняется вместо привязки по позиции.

## Сборка

`build(recipe,{mode,requirePinned})` возвращает `{report,outputs:[{path,bytes}]}`. Режим atomic по умолчанию: если любой активный файл не прошёл проверку, outputs пуст. В independent ошибка блокирует весь файл, остальные собираются. `for await (const part of workspace.buildEach(recipe,{requirePinned:true}))` выдаёт независимые результаты в порядке файлов. При обработке сохранённых рецептов включайте requirePinned: новые и повторно включённые операции без привязки потребуют проверки.

Каждая сборка начинается с исходных байтов. Экспорт проверяется повторным открытием, сверкой профиля, варианта CRC, количества, порядка и значений всех строк. `roundTrip(path)` принудительно пересобирает без изменений и выполняет ту же проверку. Атомарность касается возврата буферов, не установки на диск или проверки в игре.

`report.ok` означает отсутствие ошибок. `diagnostics` содержат `code,stage,file,operation,severity,message`; неприменимые file/operation равны null. Ошибки контракта (неверный путь, некорректный JSON или структура рецепта), отдельного open/select/compare/roundTrip выбрасываются: проверьте `isSdkError(error)` и читайте `error.diagnostic`.

Проверки в репозитории: `npm run check` (включая изолированную установку архива, тест типов без DOM и Playwright), `npm run verify:sdk` (полная проверка оригиналов в памяти).
