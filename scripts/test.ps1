$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'native-process.ps1')
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$dockerCommand = Get-Command docker.exe -ErrorAction Stop
& (Join-Path $PSScriptRoot 'compose.ps1') build
if ($LASTEXITCODE -ne 0) { throw 'Не удалось собрать сервис.' }
Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('build', '--file', (Join-Path $projectRoot 'tests/Dockerfile'), '--tag', 'ventgr-docs-tests:local', (Join-Path $projectRoot 'tests'))
if ($LASTEXITCODE -ne 0) { throw 'Не удалось собрать проверки сервера.' }
Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/src:/app/src:ro" -f $projectRoot), '--volume', ("{0}/web:/app/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), '--volume', ("{0}/examples/content:/examples:ro" -f $projectRoot), 'ventgr-docs-tests:local', 'python', '-B', '/tests/test_service.py')
if ($LASTEXITCODE -ne 0) { throw 'Проверки сервера не пройдены.' }
Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/src:/app/src:ro" -f $projectRoot), '--volume', ("{0}/web:/app/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), '--volume', ("{0}/examples/content:/examples:ro" -f $projectRoot), 'ventgr-docs-tests:local', 'python', '-B', '/tests/test_migration.py')
if ($LASTEXITCODE -ne 0) { throw 'Дополнительные проверки переноса не пройдены.' }
Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('build', '--file', (Join-Path $projectRoot 'tests/Dockerfile.dom'), '--tag', 'ventgr-docs-dom-tests:local', (Join-Path $projectRoot 'tests'))
if ($LASTEXITCODE -ne 0) { throw 'Не удалось собрать проверки интерфейса.' }
Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/reader.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки интерфейса не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/keyboard.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки обозначений клавиш не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/migration.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки восстановленного поведения не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/video-parts.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки частей видео не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/navigation.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки списка инструкций не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/src:/app/src:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-tests:local', 'python', '-B', '/tests/test_navigation_topics.py')
if ($LASTEXITCODE -ne 0) { throw 'Проверки данных тематической навигации не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/navigation-topics.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки тематического оглавления не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/src:/app/src:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-tests:local', 'python', '-B', '/tests/test_section_groups.py')
if ($LASTEXITCODE -ne 0) { throw 'Проверки групп разделов не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/section-groups.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки навигации групп разделов не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/src:/app/src:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-tests:local', 'python', '-B', '/tests/test_image_preview.py')
if ($LASTEXITCODE -ne 0) { throw 'Проверки фрагментов изображений не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/editor-entry.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки скрытого входа не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/editor-workspace.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки редактора шагов не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/content:/var/lib/ventgr/content:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-tests:local', 'python', '-B', '/tests/test_math.py')
if ($LASTEXITCODE -ne 0) { throw 'Проверки автономных формул не пройдены.' }
Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/math.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки отображения формул не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/guide-popovers.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки размещения предпросмотра изменений не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/change-highlights.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки временного выделения изменений не пройдены.' }

Invoke-VentgrNative -File $dockerCommand.Source -Arguments @('run', '--rm', '--network', 'none', '--memory', '256m', '--cpus', '1', '--volume', ("{0}/web:/web:ro" -f $projectRoot), '--volume', ("{0}/tests:/tests:ro" -f $projectRoot), 'ventgr-docs-dom-tests:local', 'node', '/tests/navigation-follow.test.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Проверки автоматической прокрутки навигации не пройдены.' }
