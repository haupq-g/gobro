param([switch]$Release)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$channel=if($Release){'release'}else{'debug'}
$dest=New-Item -ItemType Directory -Force "dist\shell"
Copy-Item ..\app\ui\*,shell\* -Destination $dest.FullName -Force
New-Item -ItemType Directory -Force dist\theme | Out-Null
Copy-Item theme\manifest.json dist\theme -Force
Copy-Item Chromium-LICENSE.txt dist -Force
$font=[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path ..\app\ui\Manrope.ttf)))
(Get-Content ..\app\src\site-font.js -Raw).Replace('__MANROPE__',$font) | Set-Content dist\shell\site-font.js -Encoding utf8
'const mediaControl='+(Get-Content ..\app\src\media.js -Raw)+(Get-Content shell\home.js -Raw) | Set-Content dist\shell\home.js -Encoding utf8
Add-Type -AssemblyName System.Drawing
$icon=[Drawing.Icon]::new((Resolve-Path ..\app\icons\icon.ico).Path,48,48)
$icon.ToBitmap().Save((Join-Path $dest.FullName 'gobro.png'),[Drawing.Imaging.ImageFormat]::Png)
$icon.Dispose()
$html=Get-Content ..\app\ui\index.html -Raw -Encoding utf8
$html=$html.Replace('<script defer src="panel.js">','<link rel="stylesheet" href="chromium.css"><script defer src="bridge.js"></script><script defer src="home.js"></script><script defer src="panel.js">')
$html | Set-Content "dist\shell\index.html" -Encoding utf8
Copy-Item host.json,"..\probe\target\$channel\gobro-chromium.exe" -Destination dist -Force
