param([switch]$PrintUrl)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'native-process.ps1')
$dockerCommand = Get-Command docker.exe -ErrorAction Stop
$container = Invoke-VentgrNative -File $dockerCommand.Source -Capture -Arguments @('ps', '--filter', 'label=com.docker.compose.project=ventgr-docs', '--filter', 'label=com.docker.compose.service=docs', '--format', '{{.ID}}')
if ($LASTEXITCODE -ne 0 -or @($container).Count -ne 1 -or -not $container) { throw 'Контейнер документации не запущен.' }
$python = @'
import json,os,urllib.request
from pathlib import Path
base=os.environ.get('VENTGR_BASE_PATH','').rstrip('/')
key=(Path(os.environ['VENTGR_CONTENT_DIR'])/'.state'/'author.key').read_text().strip()
request=urllib.request.Request('http://127.0.0.1:8000'+base+'/api/author-ticket',method='POST',headers={'Authorization':'Bearer '+key})
with urllib.request.urlopen(request,timeout=5) as response: ticket=json.load(response)['ticket']
print(base+'/#author='+ticket)
'@
$relative = Invoke-VentgrNative -File $dockerCommand.Source -Capture -Arguments @('exec', $container, 'python', '-c', $python)
if ($LASTEXITCODE -ne 0) { throw 'Не удалось открыть локальный редактор. Проверьте настройку VENTGR_LOCAL_AUTHORING.' }
$port = if ($env:VENTGR_PORT) { $env:VENTGR_PORT } else { '18080' }
$url = 'http://127.0.0.1:' + $port + $relative.Trim()
if ($PrintUrl) { Write-Output $url } else { Start-Process $url }
