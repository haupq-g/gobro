param([string]$Old, [string]$New)
$ErrorActionPreference='Stop'
$root=New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
$key=[Security.Cryptography.RSA]::Create(3072)
$hash=[Security.Cryptography.HashAlgorithmName]::SHA256
$padding=[Security.Cryptography.RSASignaturePadding]::Pss
function Test-PrivateLaunch($exe) {
    $p=Start-Process -FilePath $exe -ArgumentList '--private' -WindowStyle Hidden -PassThru
    try {
        for($i=0;$i -lt 80 -and !$p.MainWindowHandle;$i++){Start-Sleep -Milliseconds 100; $p.Refresh()}
        Start-Sleep -Milliseconds 1400
        $p.Refresh()
        Write-Output "$($p.MainWindowTitle) $($p.ExitCode)"
        if(!$p.MainWindowHandle -or !$p.CloseMainWindow() -or !$p.WaitForExit(8000) -or $p.ExitCode){throw 'Launch failed'}
    } finally {if(!$p.HasExited){$p.Kill(); $p.WaitForExit()}}
}
try {
    $target=Join-Path $root 'gobro.exe'
    $backup=Join-Path $root 'previous.exe'
    $stage=Join-Path $root 'stage/gobro.exe'
    $zip=Join-Path $root 'test.zip'
    $marker=Join-Path $root 'profile.txt'
    Set-Content -Path $marker -Value 'test'
    Copy-Item -LiteralPath $Old -Destination $target
    Test-PrivateLaunch $target
    Compress-Archive -LiteralPath $New -DestinationPath $zip
    Expand-Archive -LiteralPath $zip -DestinationPath (Split-Path $stage)
    $signature=$key.SignData([IO.File]::ReadAllBytes((Resolve-Path $New).Path),$hash,$padding)
    if($key.VerifyData([IO.File]::ReadAllBytes($target),$signature,$hash,$padding)){throw 'Invalid package accepted'}
    if((Get-FileHash $target).Hash -ne (Get-FileHash $Old).Hash){throw 'Cancellation failed'}
    if(!$key.VerifyData([IO.File]::ReadAllBytes($stage),$signature,$hash,$padding)){throw 'Verification failed'}
    [IO.File]::Replace($stage,$target,$backup)
    Test-PrivateLaunch $target
    [IO.File]::Replace($backup,$target,$stage)
    if((Get-FileHash $target).Hash -ne (Get-FileHash $Old).Hash){throw 'Rollback failed'}
    Test-PrivateLaunch $target
    if((Get-Content $marker) -ne 'test'){throw 'Marker changed'}
    Write-Output "ZIP $((Get-Item $zip).Length) bytes. Launch, verification, rollback and restart passed."
} finally {
    $key.Dispose()
    if($root.Parent.FullName -eq (Get-Item ([IO.Path]::GetTempPath())).FullName.TrimEnd('\') -and $root.Name -match '^[a-f0-9-]{36}$'){
        Remove-Item -LiteralPath $root.FullName -Recurse -Force
    }
}
