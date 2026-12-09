# Windows PowerShell 5.1: invoke native tools without changing system settings.
function Invoke-VentgrNative {
    param([string]$File, [string[]]$Arguments, [switch]$Capture)
    $quoted = foreach ($argument in $Arguments) {
        $value = [regex]::Replace([string]$argument, '(\\*)"', '$1$1\"')
        $value = [regex]::Replace($value, '(\\+)$', '$1$1')
        '"' + $value + '"'
    }
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = $File
    $start.Arguments = $quoted -join ' '
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $start.StandardErrorEncoding = [System.Text.Encoding]::UTF8
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $start
    try {
        [void]$process.Start()
        $outputTask = $process.StandardOutput.ReadToEndAsync()
        $errorTask = $process.StandardError.ReadToEndAsync()
        $process.WaitForExit()
        $outputText = $outputTask.Result
        $errorText = $errorTask.Result
        $global:LASTEXITCODE = $process.ExitCode
        if ($process.ExitCode -ne 0) { throw ($errorText + $outputText) }
        if ($Capture) { return $outputText.TrimEnd() }
        [Console]::Out.Write($outputText)
        [Console]::Error.Write($errorText)
    } finally { $process.Dispose() }
}
