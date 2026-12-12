; Optional Bluetooth-safe PC Mode driver (ViGEmBus WHQL 1.22.0) post-install prompt
; Never installs HidHide and verifies exact SHA-256 checksum before launching the signed driver setup.

!macro NSIS_HOOK_POSTINSTALL
  ; Skip prompt during silent/unattended installs or if ViGEmBus is already installed
  IfSilent skip_pc_mode
  IfFileExists "$WINDIR\System32\drivers\ViGEmBus.sys" skip_pc_mode

  MessageBox MB_YESNO|MB_ICONQUESTION \
    "Install optional PC Mode virtual gamepad driver (ViGEmBus WHQL)?$\r$\n$\r$\nPC Mode enables software remapping, precision curves, keyboard bindings, and macros on Xbox/Generic and non-native controllers. Bluetooth-safe (never installs HidHide).$\r$\n$\r$\nYou can also install or manage PC Mode anytime inside Voltgeist Studio." \
    IDNO skip_pc_mode

  DetailPrint "Downloading and verifying Microsoft WHQL-signed ViGEmBus 1.22.0..."
  nsExec::ExecToLog 'powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference = ''SilentlyContinue''; $url = ''https://github.com/nefarius/ViGEmBus/releases/download/v1.22.0/ViGEmBus_1.22.0_x64_x86_arm64.exe''; $out = Join-Path $env:TEMP ''ViGEmBus_1.22.0_x64_x86_arm64.exe''; Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $out; $hash = (Get-FileHash -Algorithm SHA256 -Path $out).Hash.ToLower(); if ($hash -ne ''89220a7865076b342892f98865f3499fb7c4cfd673159e89d352c360fd014c6a'') { Remove-Item -Force $out -ErrorAction SilentlyContinue; throw ''SHA-256 verification failed'' }; Start-Process -FilePath $out -ArgumentList ''/passive /norestart'' -Verb RunAs -Wait"'

  skip_pc_mode:
!macroend
