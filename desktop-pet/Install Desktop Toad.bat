@echo off
setlocal
cd /d "%~dp0"
if not exist "Catching Days Toad.exe" (
    powershell.exe -NoProfile -File "%~dp0desktop\Build Windows.ps1"
    if errorlevel 1 (
        echo The Windows source build needs Rust and Microsoft C++ build tools.
        pause
        exit /b 1
    )
)
powershell.exe -NoProfile -Command "$w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'Catching Days Toad.lnk')); $s.TargetPath=(Join-Path $PWD.Path 'Catching Days Toad.exe'); $s.WorkingDirectory=$PWD.Path; $s.IconLocation=(Join-Path $PWD.Path 'assets\toad.ico'); $s.Save()"
start "" "%~dp0Catching Days Toad.exe" --start-at-login %*
