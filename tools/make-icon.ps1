# 앱 아이콘(build/icon.png, 256x256) 만들기: 파란 원 + 종 모양
Add-Type -AssemblyName System.Drawing
$size = 256
$bmp = New-Object System.Drawing.Bitmap $size, $size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.Clear([System.Drawing.Color]::Transparent)
$blue = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 37, 99, 235))
$g.FillEllipse($blue, 8, 8, 240, 240)
$white = [System.Drawing.Brushes]::White
# 종 몸통
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddArc(78, 58, 100, 100, 180, 180)
$path.AddLine(178, 108, 190, 178)
$path.AddLine(190, 178, 66, 178)
$path.AddLine(66, 178, 78, 108)
$path.CloseFigure()
$g.FillPath($white, $path)
$g.FillEllipse($white, 108, 180, 40, 30)   # 종 추
$g.FillEllipse($white, 116, 42, 24, 24)    # 꼭지
$out = Join-Path $PSScriptRoot '..\build\icon.png'
New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
$bmp.Save((Resolve-Path (Split-Path $out)).Path + '\icon.png', [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
