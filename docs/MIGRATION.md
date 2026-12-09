# Карта переноса возможностей

**Повторная сверка 07.12.2026:** обнаруженные пропуски читателя, редактора, библиотеки и выгрузок исправлены. Таблица указывает источники; фактические проверки всех 27 пунктов и границы приёмки приведены в [STATUS.md](STATUS.md).

Дата: 07.12.2026. Номера соответствуют разделу 6 ПЛАН_РАБОТ.md. Результаты проверок — в [STATUS.md](STATUS.md).

ПГР: D:/Project/Git ASU_PGR/asu-pgr-doc. docs_app: D:/Work/dig_twin_doc/docs_app. local_export: D:/Work/dig_twin_doc/local_export. Исходники ВентГРАФа: D:/Work/VENTPRO/frontend-dev и backend-dev. Эти папки использовались только для чтения.

Файлы Python в столбце реализации находятся в src/ventgr_docs, сценарии — в web/assets/js, CSS — в web/assets/css.

| № | Источник | Реализация | Что адаптировано |
| --- | --- | --- | --- |
| 1 | ПГР app/index.html, app/data.json; docs_app schemas/docs.py | schema.py, storage.py, features.js | Страницы и выгрузки читают одну серверную модель. |
| 2 | ПГР app/index.html, app/data.json: changelog | web/index.html, features.js | Обложка и журнал; вступление не сочиняется. |
| 3 | ПГР app/index.html; docs_app templates/js/navigation.js | web/index.html, features.js | Постоянные ID вместо адресов по порядковому номеру. |
| 4 | ПГР app/index.html: search; docs_app templates/js/sim_docs.js | web/index.html, features.js | Индекс читаемого текста после серверной фильтрации; ранжирование, история, дополнения, Tab и подсветка слов. |
| 5 | ПГР cards.instructions; docs_app InstructionCardSchema | schema.py, features.js, editor.js | Текст экранируется; упорядоченные блоки, вложенные действия, предупреждения и таблицы внутри шага. |
| 6 | ПГР app/index.html: ссылки и позиция чтения | features.js | Ссылки на ID, позиции по адресу материала. |
| 7 | ПГР app/directory_data.json, app/index.html; docs_app DirectoryDataSchema | schema.py, features.js, pgr-controls.js | Параметры, единицы, формулы, влияние и боковая панель. |
| 8 | docs_app templates/js/terms.js | schema.py, features.js | Словарь в JSON; тексты чужих продуктов не копируются. |
| 9 | ПГР app/index.html: img-modal, openImageModal | pgr-controls.js, pgr-controls.css | Исходные масштаб, панорамирование, кнопки, клавиши и сворачивание сетки после трёх снимков. |
| 10 | ПГР app/index.html: demo-inline, demo-player, bindDemoControls | pgr-controls.js, pgr-controls.css | Исходный плеер; GIF, части ролика, наблюдение за видимостью; тот же video переносится в окно и обратно. |
| 11 | ПГР app/index.html: pdf-export-modal, VectorPdf | exports.py, pgr-controls.js | Исходные окно и загрузчик, подсчёт страниц и кнопки PDF в оглавлении; формирование через ReportLab. |
| 12 | ПГР app/index.html; local_export/word.js | exports.py, pgr-controls.js | Word на сервере через python-docx, настоящие списки и таблицы. |
| 13 | ПГР app/index.html; local_export/html_copy.js | exports.py, features.js | Оболочка и ресурсы встроены в один разрешённый комплект. |
| 14 | ПГР app/index.html: pdocs | main.py, exports.py, pgr-controls.js | Исходное окно и локальные просмотрщики Word/Excel, группировки, сохранение выбора, Ctrl+Shift+O; проверяемая выдача. |
| 15 | ПГР app/index.html: технические материалы | schema.py, features.js, editor.js | Каталог в JSON, без обращения к боту. |
| 16 | ПГР app/data.json: changelog; app/index.html | schema.py, features.js | Журнал с явными ID, группами изменений, раскрываемыми списками, предпросмотром и подсветкой строк. |
| 17 | frontend-dev/src/shared/styles/tokens.scss, mixins.scss; HomeLogoButton.tsx | ventgraph-tokens.css, theme.css, web/index.html | Светлая палитра, Arial и исходный SVG ВентГРАФа. |
| 18 | ПГР app/index.html: sidebar, resize, media queries | web/index.html, pgr-controls.css, features.css | Сворачивание и ширина меню, исходные правила размеров окон; браузерная проверка не выполнена. |
| 19 | backend-dev: внешний контекст; docs_app use_cases/mixins.py | access.py, main.py | Самостоятельный HTTP-контракт; реальное подключение выполняет сторона размещения. |
| 20 | backend-dev: permissions.yaml; docs_app DocumentationPageSchema | permissions.json, access.py, schema.py | Коды без обязательной точки, отдельные all/any, без имён ролей. |
| 21 | docs_app use_cases/docs.py, web/images.py | access.py, main.py, exports.py | Проверяется принадлежность каждого файла разрешённому материалу. |
| 22 | frontend-dev: ui.mvp_toolbar и раскладки команд | schema.py, access.py, editor.js | Полное тело full/mvp; обязательные действия не фильтруются по одному. |
| 23 | ПГР ссылки на инструкции; docs_app templates/js/navigation.js | features.js, main.py | ID статьи и действия, параметры открытия и префикс. |
| 24 | docs_app templates/js/admin.js, api/v1/admin.py; ПГР формы справочников | editor.js, main.py | Формы и предпросмотр статей, справочников, терминов, каталога и черновой библиотеки; sim_platform исключён. |
| 25 | docs_app: отдельная админка; условия самостоятельного сервиса | access.py, main.py | documentation.edit либо настраиваемый код, локальный одноразовый билет. |
| 26 | docs_app repositories/docs.py; ПГР app/server.js | storage.py, schema.py, main.py | Межпроцессный flock, SHA-256, атомарная замена, история и восстановление. |
| 27 | Локальные ресурсы ПГР; запрет внешних обязательных сервисов | Dockerfile, requirements.lock, web/assets | Все библиотеки и шрифты внутри поставки; проверки без сети. |

## Форматы материалов

| Исходное поле или ресурс | Поле самостоятельной справки | Правило |
| --- | --- | --- |
| ПГР title, version, changelog | title, version, updated, changelog | Явные даты и ссылки на постоянные ID |
| ПГР cards; docs_app cards.descriptive/instructions/about | sections[].articles[] | Группы и аудитории задаёт автор; чужие роли и продукты не переносятся |
| description/content, items/details, steps/substeps | description, paragraphs, items, steps, blocks | Формулировки, чередование блоков и вложенность сохраняются; пояснение не заменяется новым текстом |
| Изображения и демонстрации | images/videos статьи или действия, blocks[].image/video | Файлы в media/, подпись и тип; GIF, tab/poster и images_export_only; без внешних URL |
| directory_data.json: directories.parameters | references | Название, описание, unit, symbol, formula, influence, links; group, shown_in, impact, color; article/step.reference_ids |
| Жёстко заданные словари terms.js | terms | Определения ВентГРАФа добавляет автор, словарь чужого продукта не импортируется |
| Файлы библиотеки | documents | Постоянный ID, категория, groups, archived, src, requires, offline_allowed |
| Технические карточки | catalog | Описание, ссылки на статьи и связи related |
| requiredPermissions | requires.all / requires.any | Семантика задаётся явно; чужое условие не копируется автоматически |
| Разные расположения команды | variants.full / variants.mvp | Полная процедура для каждого варианта |
| Порядковые адреса шагов | id статьи и действия | ID сохраняется при переименовании и перемещении |

Это карта сопоставления, а не универсальный автоматический конвертер чужого JSON. Скрипт import-content.py загружает уже проверенный комплект формата VentGR в пустой том. Массовое наполнение требует выбранной актуальной редакции; ради проверки функций содержимое не сочинялось.

## Зависимости и известные ошибки источников

- ПГР app/server.js перенаправляет /api/* на AI_BOT_URL раньше собственных обработчиков. Этот сервер не перенесён. Маршруты справки обслуживает самостоятельный FastAPI.
- ПГР docker-compose.yml включает ai-bot, Ollama и Redis; бот использует отдельное хранилище. В compose.yaml VentGR один сервис docs; этих зависимостей нет.
- docs_app use_cases и API зависят от sim_platform и чужой авторизации. Они изучены как образец, но не включены в контейнер.
- Ограничение docs_app на точку в коде разрешения заменено проверкой каталога ВентГРАФа. Проверены model, results, admin и отдельное право автора.
- Проверка изображений учитывает разрешённую статью, а не только общий доступ к документации. Закрытые файлы, ZIP, выгрузки и прямые URL проверены отдельно.
- Блокировка asyncio.Lock внутри процесса заменена файловой блокировкой с проверкой конфликтов между отдельными процессами.
- Необъявленная unitText из редактора docs_app не используется: единицы берутся из проверенного поля unit.
- Веб-зависимости: локальные Tailwind, JSZip, docx-preview и SheetJS из ПГР. Сервер: FastAPI/Pydantic/Uvicorn, ReportLab, python-docx, openpyxl, Pillow и закреплённые транзитивные пакеты. Точный состав — requirements.lock.

## Сверка оформления

Из app/index.html ПГР перенесены ряд SVG, размеры кнопки скачивания 36×36, окна выгрузки до 680 px, индикатора 14×14 и оболочки галереи, плеера, библиотеки, бокового справочника и панели совпадений. Восстановлены таблица справочников, дополнения поиска, сворачивание сетки снимков, GIF, части роликов, элементы оглавления и журнала; проверенные сценарии перечислены в STATUS.md. Акцент, шрифт и знак соответствуют согласованным исходникам ВентГРАФа. Контейнерные окна подключены через dialog, чтобы они открывались поверх предпросмотра редактора; это техническое подключение исходной компоновки.

Проверены действия в DOM и соответствие исходному коду. Визуальный просмотр сайта инструментом браузера недоступен. Это ограничение не заменяется отметкой о визуальной приёмке.
