$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$key='HKCU:\Software\Chromium\NativeMessagingHosts\local.gobro.chromium'
if(Test-Path -LiteralPath $key){throw 'Existing host registered'}
New-Item $key -Force | Out-Null
try{
 Set-Item -LiteralPath $key -Value "$root\dist\host.json"
 Push-Location "$HOME\.local\unslop-tools"
 try{node "$PSScriptRoot\smoke.cjs"}finally{Pop-Location}
 if($LASTEXITCODE){throw 'Smoke test failed'}
}finally{
 if((Get-Item -LiteralPath $key).GetValue('') -eq "$root\dist\host.json"){Remove-Item -LiteralPath $key}
}
