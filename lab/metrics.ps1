param([int]$Root)
$ErrorActionPreference='Stop'
function Get-TreeSample {
    $rows=Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe' OR Name='brave.exe' OR ProcessId=$Root"
    $ids=@($Root)
    do {
        $more=@($rows | Where-Object {$_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids} | Select-Object -ExpandProperty ProcessId)
        $ids+=$more
    } while ($more.Count)
    $tree=@($rows | Where-Object ProcessId -In $ids)
    $times=@{}
    foreach ($row in $tree) {$times[$row.ProcessId]=($row.KernelModeTime+$row.UserModeTime)/1e7}
    [pscustomobject]@{times=$times;elapsed=[Diagnostics.Stopwatch]::GetTimestamp();count=$tree.Count;
        mb=[math]::Round(($tree | Measure-Object WorkingSetSize -Sum).Sum/1MB,1);
        gpu=@($tree | Where-Object CommandLine -Match 'type=gpu-process').Count}
}
$a=Get-TreeSample
Start-Sleep -Seconds 2
$b=Get-TreeSample
$duration=($b.elapsed-$a.elapsed)/[Diagnostics.Stopwatch]::Frequency
$cpu=0
foreach ($key in $b.times.Keys) {if ($a.times.ContainsKey($key)) {$cpu+=$b.times[$key]-$a.times[$key]}}
if ($b.count -lt 2) {throw 'missing browser processes'}
@{processes=$b.count;gpu=$b.gpu;workingMiB=$b.mb;cpuPct=[math]::Round(100*$cpu/$duration/[Environment]::ProcessorCount,3);seconds=[math]::Round($duration,3);stable=($a.count -eq $b.count -and @($b.times.Keys | Where-Object {!$a.times.ContainsKey($_)}).Count -eq 0)} | ConvertTo-Json -Compress
