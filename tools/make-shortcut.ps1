# 설치 파일이 스마트 앱 컨트롤에 막힐 때: 터미널 창 없이 앱을 여는 바탕화면 바로가기 만들기
# 실행: powershell -ExecutionPolicy Bypass -File tools\make-shortcut.ps1
$app = Resolve-Path (Join-Path $PSScriptRoot '..')
$electron = Join-Path $app 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path $electron)) { Write-Host '먼저 npm install 을 해 주세요.'; exit 1 }
$desktop = [Environment]::GetFolderPath('Desktop')
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut((Join-Path $desktop '고창 강사 공고 알림.lnk'))
$lnk.TargetPath = $electron
$lnk.Arguments = "`"$app`""
$lnk.WorkingDirectory = "$app"
$lnk.IconLocation = $electron
$lnk.Description = '고창 강사 공고 알림'
$lnk.Save()
Write-Host '바탕화면에 바로가기를 만들었어요.'
