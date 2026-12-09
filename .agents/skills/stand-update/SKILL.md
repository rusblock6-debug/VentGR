---
name: stand-update
description: >-
  Пересборка локальной копии АСУ ПГР «РудНИР» из свежего кода: пользователь принёс обновление PGR_PROJ, и копию
  в Docker (сервер и борт) нужно собрать заново, поднять, проверить и убрать за собой кэш сборки.
  Запускается только командой пользователя.
metadata:
  argument-hint: "[папка с новым кодом, если это не PGR_PROJ]"
---

# Пересборка локальной копии из свежего кода

Пользователь примерно раз в месяц приносит свежий код. Задача: собрать из него те же два набора контейнеров,
поднять, проверить, убрать свой мусор из Docker. Данные в базе при этом сохраняются.

Сначала прочитать скилл `stand` (`D:\Project\Git ASU_PGR\.agents\skills\stand\SKILL.md`): там адреса, вход,
проверки и запреты. Они действуют и здесь.

Папку с кодом брать из запроса пользователя; если она не названа, использовать `D:\Project\Git ASU_PGR\PGR_PROJ`.

Три правила, на которых всё держится:

- **Код не правится.** Если сборка или запуск ломаются, чинить свои файлы: `compose.yaml`, `compose.bort.yaml`,
  `docker\`, `patches\`, сценарии в `seed\` и `shots\`.
- **Чинить только то, без чего копия не поднимется.** Улучшения данных, сценариев и проверок называть одной строкой
  и ждать ответа.
- **В Docker убирать только своё, по списку.** Общие команды очистки заденут другие проекты пользователя.

Пока идёт пересборка, копия недоступна другим открытым чатам. Сказать об этом пользователю перед шагом 5.

## 1. Код

- Код лежит в `PGR_PROJ`: ничего не делать.
- Код в другой папке: прописать её в `local-stand\.env` в переменной `PGR_SRC` (сейчас `../PGR_PROJ`).
- Принесены архивы, и не сказано, куда их распаковывать: спросить, заменить `PGR_PROJ` или положить рядом.
  Старый код без просьбы не удалять. Раскладка после распаковки: `<группа>\<репозиторий>-dev`.

Проверить, что на месте все папки, из которых идёт сборка (пути от папки с кодом):

```text
auth\auth-lib-main               platform-sdk\platform-sdk-main     audit\audit-main
database\postgres-disp-dev       messaging\rabbitmq-disp-dev        auth\auth-service-backend-dev
api-gateway\api-gateway-dev      graph\graph-service-backend-dev    dispatching\dispa-backend-dev
export-import\export-import-service-dev   enterprise\enterprise-service-dev
client-apps\client-disp-dev      bort\bort-client-dev
```

Если репозиторий переименован или переехал, поправить путь в своём файле compose.

Группу для репозитория брать из прежней раскладки. С 26.10.2026 три библиотеки приходят с ветки main
(`auth-lib-main`, `platform-sdk-main`, `audit-main`), папки названы как в архиве. Тогда же появились
`database\clickhouse-server-main`, `database\pgbouncer-disp-main`, `infrastructure\iot-daemon-main`,
`iot-lora\iot-toolkit-dev`, `bort\sensor-control-dev`. Прежний код лежит рядом в `PGR_PROJ_<дата>`.

Папку `PGR_PROJ` не переименовывать: её подключает к себе контейнер `pgr-ai-bot`. Прежний код скопировать
в `PGR_PROJ_<дата прежнего кода>`, затем заменить каждый репозиторий внутри `PGR_PROJ`. Если папку репозитория
держит редактор («Device or resource busy»), она остаётся пустой: новое содержимое скопировать в неё.
Архивы в `обновить\infra-services` раскладываются так же, по прежним группам. Дубль архива с «(1)» в имени пропускать.

## 2. Запомнить, что в Docker своё

```text
python "D:\Project\Git ASU_PGR\.agents\skills\stand-update\scripts\own_cache.py" snapshot "D:\Project\Git ASU_PGR\local-stand\_before\cache_ids_before_update.txt"
docker images --filter "reference=pgr-local/*" --format "{{.ID}}" > "D:\Project\Git ASU_PGR\local-stand\_before\image_ids_before_update.txt"
```

Первая команда записывает записи кэша сборки, которые были до сборки. Разница после сборки доказывает
принадлежность этой задаче только на отдельном builder, который используется исключительно этой задачей.
На общем builder в разницу может попасть чужая сборка: список подходит для сравнения, но не для удаления.
Если файл уже есть, сохранить его как след предыдущей сборки под отдельным именем в той же папке и снять новый
список. Старый снимок не даёт права автоматически удалять всё, что появилось после него.

Вторая записывает нынешние образы копии. После пересборки они потеряют имя и останутся висеть по несколько
сотен мегабайт каждый, их нужно будет удалить по этим номерам.

## 3. Копия базы

В базе лежит то, что пользователь вводил руками, а новый код при запуске меняет структуру таблиц.
Команды для PowerShell через `exec_command`, сервер должен работать. У каждой копии свой каталог в контейнере
и своё имя архива; прежние копии в `backup` не удалять.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$backupTag = [guid]::NewGuid().ToString('N')
$containerBackup = "/tmp/pgr-backup-$backupTag"
$backupFile = Join-Path 'D:\Project\Git ASU_PGR\local-stand\backup' "server-db-$backupTag.tar.gz"
docker exec pgr-local-postgres-1 pg_basebackup -U postgres -D $containerBackup -Ft -z -X fetch
if ($LASTEXITCODE -ne 0) { throw 'Не удалось создать копию базы' }
docker cp "pgr-local-postgres-1:${containerBackup}/base.tar.gz" $backupFile
if ($LASTEXITCODE -ne 0) { throw 'Не удалось скопировать архив базы' }
@'
import gzip, sys, tarfile
with gzip.open(sys.argv[1], 'rb') as stream:
    while stream.read(1024 * 1024):
        pass
with tarfile.open(sys.argv[1], 'r:gz') as archive:
    names = {item.name.removeprefix('./') for item in archive}
    required = {'PG_VERSION', 'backup_label', 'global/pg_control'}
    if not required <= names:
        raise SystemExit('Нет обязательных файлов в архиве')
print('Архив проверен: 3 обязательных файла, gzip без ошибок')
'@ | python -X utf8 - $backupFile
if ($LASTEXITCODE -ne 0) { throw 'Архив не прошёл проверку; временную копию сохранить' }
if ($containerBackup -notmatch '^/tmp/pgr-backup-[0-9a-f]{32}$') { throw 'Неожиданный путь временной копии' }
docker exec pgr-local-postgres-1 rm -rf -- $containerBackup
if ($LASTEXITCODE -ne 0) { throw 'Архив сохранён, но временный каталог контейнера не удалён' }
```

Восстановление: остановить оба набора, распаковать архив в пустой том `pgr-local_postgres-data`, поднять.
Без просьбы пользователя не восстанавливать.

Если копии в Docker ещё нет (первая сборка), шаг пропустить.

## 4. Правки поверх кода

Файлы из `local-stand\patches\<сервис>\` при сборке ложатся поверх кода сервиса. Каждая правка это копия файла
из старого кода: поверх нового она молча вернёт старое содержимое. Поэтому имеющиеся правки перенести
в `patches_old_<дата прежнего кода>` и собрать без них. Возвращать правку, сделанную заново по новому файлу,
только если ошибка повторилась, и записать её в `patches\README.md`.

На 26.10.2026 папки `patches\<сервис>` пусты.

## 5. Сборка

Журнал писать в свою временную папку. Сервер собирается около 4 минут, борт около минуты. Через `exec_command`
получать идентификатор продолжающейся команды и затем читать результат через `write_stdin`; отдельное видимое
окно терминала не открывать. Следующий этап запускать после успешного завершения предыдущего.

```powershell
$taskLog = Join-Path ([System.IO.Path]::GetTempPath()) ('pgr-build-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $taskLog | Out-Null
docker compose -f 'D:/Project/Git ASU_PGR/local-stand/compose.yaml' --progress plain build > "$taskLog/build.log" 2>&1
if ($LASTEXITCODE -ne 0) { throw "Сборка сервера не удалась; журнал $taskLog/build.log" }
docker compose -f 'D:/Project/Git ASU_PGR/local-stand/compose.bort.yaml' --progress plain build bort-client > "$taskLog/build_bort.log" 2>&1
if ($LASTEXITCODE -ne 0) { throw "Сборка борта не удалась; журнал $taskLog/build_bort.log" }
$taskLog
```

Если этапы выполняются отдельными вызовами `exec_command`, передавать уже созданный путь явно: переменные
PowerShell между вызовами не сохраняются.

У борта собирается только экран `bort-client`: остальные его контейнеры работают на серверных образах
`pgr-local/trip-service-server` и `pgr-local/api-gateway`.

Ошибки искать так: `rg -n "ERROR|error:|failed to|npm error|error TS|not found" "<папка журнала>/build.log"`.

Dockerfile интерфейса диспетчера пишет `npm ci || true` и `npm run build || true`: сетевой сбой при скачивании
пакетов (`ECONNRESET`) не останавливает сборку, образ выходит без интерфейса, а неудачный шаг попадает в кэш.
Признак в журнале: `npm error` и `tsc: not found`. Пересобрать только его и без кэша:
`docker compose -f "...\compose.yaml" --progress plain build --no-cache client-disp`, затем убедиться,
что в журнале есть `✓ built`.
Python-сервисы собираются одним файлом `docker\python-service.Dockerfile` на публичном `python:3.13-slim`.
Внутренние библиотеки (`auth-lib`, `platform-sdk`, `audit-lib`) ставятся из папок кода, потому что закрытый
реестр пакетов с машины пользователя недоступен. Если сервису понадобилась новая внутренняя библиотека,
подключить её тем же способом.

## 6. Сверка переменных сервисов

Новый код может требовать переменных, которых в наших файлах нет: сервис тогда падает при запуске. Образцы лежат в коде.

```text
python "D:\Project\Git ASU_PGR\.agents\skills\stand-update\scripts\cmp_env.py" "<код>\dispatching\dispatching-server-repo-dev\docker-compose.server.yaml" "D:\Project\Git ASU_PGR\local-stand\compose.yaml"
python "D:\Project\Git ASU_PGR\.agents\skills\stand-update\scripts\cmp_env.py" "<код>\dispatching\dispatching-repo-dev\docker-compose.bort.yaml" "D:\Project\Git ASU_PGR\local-stand\compose.bort.yaml" bort-trip=trip-service bort-broker=trip-transport-service bort-gateway=api-gateway bort-redis=redis bort-nanomq=nanomq
```

Переменную из строки «только в образце» добавить в свой файл с локальным значением. Сервисы из образца, которых
в копии нет (репликация, ClickHouse, event-formatter, MinIO и другие), не добавлять: копия это фасад.

Расхождения, которые были на 07.10.2026 и оставлены намеренно:

| Сервис | Только в образце | Почему не добавлено |
| --- | --- | --- |
| `client-disp` | `GRAFANA_UPSTREAM`, `STAND_ID` | Grafana в копии нет |
| `graph-service-backend`, `trip-service-server` | `WIFI_EVENT_DISPATCHER_HOST`, `WIFI_EVENT_DISPATCHER_PORT` | сервиса нет; без него время последней связи техники пустое, сервисы работают (код от 11.11.2026) |
| `bort-trip`, `bort-broker` | `SM_TRACE*` | трассировка шлёт данные на внешний сервер, не включать |
| `bort-trip`, `bort-broker` | `HOST`, `PORT` | работает на значениях по умолчанию |
| `bort-nanomq` | `SERVER_NANOMQ_*`, `SYNC_SERVICE_*`, `VEHICLE_ID` | брокер борта намеренно не связан с серверным, иначе наряды задвоятся |

`bort-feed` в образце нет: это наша замена службы репликации.

У `graph-service-backend` переменные `ROADNET_*` (импорт графа из «Двойника») заданы намеренно мёртвым адресом
`127.0.0.1:1`: значения по умолчанию в коде ведут на дев-стенд под сервисной учётной записью.

## 7. Запуск и проверка

1. `docker compose -f "...\compose.yaml" up -d`, дождаться адресов сервера (блок «Проверить» в скилле `stand`).
2. `docker compose -f "...\compose.bort.yaml" up -d`: контейнеры борта пересоздадутся на новых образах.
3. Должно работать 11 и 7 контейнеров. Упавший сервис смотреть по журналу:
   `docker compose -f "...\compose.yaml" logs --tail 80 <сервис>`.
4. Обойти страницы диспетчера: `python "D:\Project\Git ASU_PGR\local-stand\shots\pages.py"`. Сценарий печатает
   по каждой странице запросы, ответившие ошибкой. «История изменений системы» (`user-actions-log`) с ошибками это известное состояние.
   Если в новом коде страница появилась, пропала или сменила адрес, поправить список `PAGES` в сценарии.
5. Войти на борт под `admin` и убедиться, что открылся главный экран:
   `python "D:\Project\Git ASU_PGR\local-stand\shots\bort.py" "<своя временная папка>" login`.

Если сервис не стартует из-за старых данных в базе, базу самому не стирать. Показать пользователю ошибку
и предложить стереть и заполнить заново (пропадёт введённое руками, копия базы есть). Решает пользователь.

Если сменилось название плитки на стартовой странице (сейчас «РудНИР»), сценарии входа перестанут находить её:
поправить текст в `shots\smoke.py`, `shots\pages.py`, `shots\operational.py`.

## 8. Убрать за собой

Кэш сборки удалять по разнице только на отдельном builder этой задачи. Текущий builder можно проверить
командой `docker buildx ls`; само наличие свободного builder или отсутствие процесса сборки сейчас не доказывает,
что им никто больше не пользовался. `own_cache.py` не умеет определять владельца записей. Если сборка шла на
общем builder, этот шаг очистки пропустить, сохранить список и сообщить, что кэш оставлен. Остальные проверки
и удаление прежних образов локальной копии продолжить.

Для отдельного builder, на котором выполнены оба снимка и сама сборка (около 3 минут, идёт проходами):

```text
python "D:\Project\Git ASU_PGR\.agents\skills\stand-update\scripts\own_cache.py" prune "D:\Project\Git ASU_PGR\local-stand\_before\cache_ids_before_update.txt"
```

В конце должно быть «своих записей осталось: 0» и «записей из списка „до“ на месте: N из N».

Старые образы копии, по номерам из шага 2 (PowerShell):

```powershell
Get-Content "D:\Project\Git ASU_PGR\local-stand\_before\image_ids_before_update.txt" | ForEach-Object { docker image rm $_ }
```

Команда отказывается удалять образ, который занят контейнером или остался под своим именем: это нормально,
значит он не пересобирался. Ответ «No such image» значит, что образ уже удалён вместе с кэшем (так было 16.11.2026).
`docker image prune` не применять: он удалит и безымянные образы других проектов.

Каждый файл `*_before_update.txt` удалять только после завершения соответствующей очистки; при пропуске
очистки кэша его список сохранить.

## 9. Демо-данные

Не трогать, если пользователь в этой же команде не попросил обновить их. Порядок и предупреждения описаны
в разделе «Обновить демо-данные» скилла `stand`. Копия базы из шага 3 уже есть, повторять её не нужно.

`seed.py` шлёт данные теми же запросами, что и интерфейс, поэтому на новом коде может упасть: чинить его,
а не код. Что уже находили:

- рейс создаётся двумя отметками (`loading_timestamp`, `end_unloading_timestamp`), передаётся только вес;
- начальный остаток у мест разгрузки слать только при включённой настройке предприятия `track_remainings_at_unload`;
- шлюз портит «+» в параметрах запроса, время слать в UTC с «Z»;
- семи статусам простоев нужны виды техники `shas, pdm`, иначе борт показывает одну категорию. В `seed.py` этого нет.

`bort\map_sim.py` читает базу напрямую, поэтому новая схема таблиц его роняет. С кода от 11.11.2026 флаг
`is_deleted` заменён отметкой `is_deleted_at` (пусто значит не удалено), запросы имитатора исправлены.
После пересборки запустить имитатор на переднем плане на 15 секунд и проверить, что он печатает машины.

`bort\sim.py` шлёт метки мест в формате борта. С кода от 11.11.2026 это тема `truck/<id>/geotags` и сообщение
`{"geotags": [{"mac": ..., "signal_level": 90}]}`: вход в место с первого сообщения, выход после 5 с пустого списка.
Признак, что формат снова сменился: у статусов машины пустое место (`cycle_state_history.place_id`), а факты бурения
разных мест склеиваются в один. Проверять по подписке борта в журнале `bort-trip` («Subscribed to MQTT topic»).

Обход страниц не замечает смены адреса: «Страница не найдена» не даёт ошибок в запросах. После пересборки сверять
список `PAGES` в `shots\pages.py` и `features\scripts\ui_pages.py` с `src\shared\router\routes.ts` интерфейса
(с 11.11.2026 «Управление БВР» — `/app/drill-control` вместо `/app/blasting-planning`).

## 10. Каталог сервисов в админке

Этот шаг выполнять, если пользователь также попросил обновить каталог сервисов или сайт руководства.
Одна просьба пересобрать локальный стенд не включает изменения в `asu-pgr-doc`; в этом случае шаг пропустить.

Раздел «Сервисы» панели администратора сайта руководства считается из `PGR_PROJ` (контейнер `pgr-ai-bot` видит
папку по монтированию). Пересобрать тем же запросом, что и кнопка ⟳, и получить отчёт о разнице:

```powershell
@'
import os, urllib.request
request = urllib.request.Request(
    'http://localhost:8000/api/admin/catalog/rebuild',
    headers={'X-API-Key': os.environ['API_KEY']}, method='POST')
with urllib.request.urlopen(request, timeout=900) as response:
    print(response.read().decode('utf-8'))
'@ | docker exec -i pgr-ai-bot python - | Set-Content -Encoding UTF8 -LiteralPath '<папка журнала>/catalog_rebuild.json'
if ($LASTEXITCODE -ne 0) { throw 'Пересборка каталога не удалась' }
```

Ключ профиля в `asu-pgr-doc\service_catalog\content\profiles.py` равен имени папки репозитория. Если папка
переименована (как `-dev` на `-main`), переименовать ключ и пути в полях `ref` и `c` до пересборки, иначе карточка
пропадёт. Профили новых репозиториев (`repos_without_profile` в отчёте) пишутся руками: предложить, не писать.
Пересборка меняет `data\services_data.json` и `dist\index.html` в рабочей копии; коммитит пользователь.

## 11. Записать новое состояние

Скилл `stand` читает каждый чат, поэтому факты в нём должны быть верными. Если после пересборки изменились
число контейнеров, адреса, название плитки, способ входа или список того, что не работает, сразу поправить
`D:\Project\Git ASU_PGR\.agents\skills\stand\SKILL.md`. Таблицу намеренных расхождений в шаге 6 этого скилла
обновить тоже.

## Что вернуть пользователю

- что собралось и поднялось, сколько контейнеров работает;
- результат обхода страниц: какие открываются без ошибок, какие нет;
- какие переменные и пути пришлось добавить или поменять в своих файлах;
- что сломалось и осталось несделанным, с текстом ошибки;
- итог уборки: сколько своих записей кэша и образов удалено, целы ли записи пользователя;
- если каталог пересобирался: репозитории, контейнеры и таблицы, которые появились и пропали, репозитории без профиля;
- изменения интерфейса, замеченные по пути (новая или пропавшая страница, другое название), по строке на каждое:
  это вход для обновления руководства.
