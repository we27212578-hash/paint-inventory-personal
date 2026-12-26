@echo off
set "APPDIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$n=(Get-Command node -ErrorAction Stop).Source; $s=(New-Object -ComObject WScript.Shell).CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Startup'),'PaintInventory.lnk')); $s.TargetPath=$n; $s.Arguments='server\server.mjs'; $s.WorkingDirectory=$env:APPDIR; $s.WindowStyle=7; $s.Save()"
if errorlevel 1 (echo Failed. Please run start.cmd first to check Node.js.) else (echo Done. Paint Inventory will start when you sign in to Windows.)
pause
