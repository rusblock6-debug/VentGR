$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'native-process.ps1')
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$dockerCommand = Get-Command docker.exe -ErrorAction SilentlyContinue
if ($null -eq $dockerCommand) {
    $dockerCommand = Get-Command docker -ErrorAction Stop
}
$dockerDirectory = Split-Path -Parent $dockerCommand.Source
$desktopCompose = Join-Path $dockerDirectory '..\cli-plugins\docker-compose.exe'

# Discover Desktop beside docker, without relying on environment variables.
if (Test-Path -LiteralPath $desktopCompose -PathType Leaf) {
    Invoke-VentgrNative -File $desktopCompose -Arguments (@('--project-directory', $projectRoot) + $args)
} else {
    Invoke-VentgrNative -File $dockerCommand.Source -Arguments (@('compose', '--project-directory', $projectRoot) + $args)
}

