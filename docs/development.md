# Разработка DATelier

[Локальный запуск](../README.md) · [Проверки](verification.md) · [Выпуск SDK](releases.md)

**Стек:** React, TypeScript, Vite, Web APIs, Playwright. XOR, Blowfish, RSA, проверка CRC32, упаковка zlib и обратное сохранение выполняются в браузере.

| Путь | Назначение |
| --- | --- |
| [`src/datContainer.ts`](../src/datContainer.ts), [`src/gamekit413.ts`](../src/gamekit413.ts), [`src/lineage413.ts`](../src/lineage413.ts), [`src/rsa413Payload.ts`](../src/rsa413Payload.ts) | Определение физического контейнера, кодеки Gamekit и Lineage, общий RSA/zlib |
| [`src/lineageClassic.ts`](../src/lineageClassic.ts), [`src/datChecksum.ts`](../src/datChecksum.ts), [`src/datExport.ts`](../src/datExport.ts) | Протоколы 111–212, контрольные суммы и общий выбор выходного контейнера |
| [`src/lineageWorldProfiles.ts`](../src/lineageWorldProfiles.ts), [`src/lineageEquipmentProfiles.ts`](../src/lineageEquipmentProfiles.ts) | Схемы квестов, зон, дополнительных эффектов, брони, оружия и NPC |
| [`src/binary.ts`](../src/binary.ts), [`src/plain.ts`](../src/plain.ts), [`src/textTable.ts`](../src/textTable.ts) | Общие двоичные примитивы и схемы SystemMsg / ID + ASCF |
| [`src/structuredSchema.ts`](../src/structuredSchema.ts), [`src/structuredProfiles.ts`](../src/structuredProfiles.ts), [`src/structuredTable.ts`](../src/structuredTable.ts) | Общие типы схем, реестр, локализованные и модульные общие DAT, единый двоичный кодек |
| [`src/profiles.ts`](../src/profiles.ts), [`src/documents.ts`](../src/documents.ts), [`src/files.ts`](../src/files.ts), [`src/structuredDocuments.ts`](../src/structuredDocuments.ts) | Реестр профилей, маршрутизация импорта и экспорта документов |
| [`src/model.ts`](../src/model.ts), [`src/history.ts`](../src/history.ts), [`src/Workspace.ts`](../src/Workspace.ts) | Модель, валидация, история и открытые документы |
| [`src/Dictionary.tsx`](../src/Dictionary.tsx), [`src/Inspector.tsx`](../src/Inspector.tsx), [`src/Advanced.tsx`](../src/Advanced.tsx), [`src/Compare.tsx`](../src/Compare.tsx), [`src/TextEditor.tsx`](../src/TextEditor.tsx), [`src/StructuredEditor.tsx`](../src/StructuredEditor.tsx) | Основные экраны редактора |
| [`src/Sound.tsx`](../src/Sound.tsx), [`src/soundCatalog.ts`](../src/soundCatalog.ts) | Каталог и воспроизведение звуков |
| [`public/originals/`](../public/originals/) и [`src/originals.json`](../src/originals.json) | Библиотека 78 проверенных Gamekit DAT и индекс размеров/SHA-256 |
| `fixtures/local/scryde-high-five/` (игнорируется Git) | Необязательные локальные нормализованные регрессионные образцы; в сборку не входят |
| [`public/sound-previews/`](../public/sound-previews/) | Аудиообразцы для прослушивания |
| [`tests/`](../tests/) | Модульные и браузерные проверки |

<details>
<summary><strong>Необязательные локальные регрессионные образцы</strong></summary>

Для сборки и браузерных тестов достаточно библиотеки, включённой в репозиторий. При наличии отдельных исторических образцов разработчик может импортировать их в исключённую из Git папку `fixtures/local/scryde-high-five/`. Импортер принимает только байтовые копии с известными SHA-256 из [исторического манифеста](library-source.json), проверяет нормализованный хеш и не меняет исходный файл.

```powershell
npm run fixtures -- "C:\path\to\local-dat-copies" "C:\path\to\other-copies"
npm run verify:fixtures
npm run restore:originals
npm run verify:originals
npm run check
```

Из локального корпуса команда `restore:originals` восстанавливает только записанные в историческом манифесте 78 копий: 70 исходных Gamekit побайтно и 8 известных стандартных 413 с совместимой оболочкой Gamekit. `verify:originals` сверяет заголовки, размеры, CRC и SHA-256. Сборка также проверяет, что в `public/` и `dist/` нет незаявленных DAT. При отсутствии полного приватного набора пропускаются лишь зависящие от него регрессии. Публичная библиотека и тесты локального импорта работают независимо от приватных копий.

</details>
