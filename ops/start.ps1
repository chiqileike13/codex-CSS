param([switch]$NoBrowser)
$ErrorActionPreference='Stop'
function Test-OperationsPanel {
    try { return (Invoke-RestMethod -TimeoutSec 3 -Uri 'http://127.0.0.1:17860/ping').app -eq 'tk-ops' }
    catch {return $false}
}
if(!(Test-OperationsPanel)){
    $node=(Get-Command node.exe).Source
    $service=Start-Process -FilePath $node -WorkingDirectory $PSScriptRoot -ArgumentList 'server.cjs' -WindowStyle Hidden -PassThru
    for($i=0;$i -lt 20;$i++){
        Start-Sleep -Milliseconds 300
        if(Test-OperationsPanel){break}
        if($service.HasExited){throw 'Check local ports 17860 and 17861.'}
    }
}
if(!(Test-OperationsPanel)){throw 'Unable to start the local dashboard.'}
Write-Output 'http://127.0.0.1:17860/'
if(!$NoBrowser){Start-Process 'http://127.0.0.1:17860/'}
