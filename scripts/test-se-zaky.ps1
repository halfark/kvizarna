# Test se žáky z notebooku přes jednorázový tunel Cloudflare (náhodná adresa https://….trycloudflare.com).
# Nepotřebuje účet ani Tailscale; po ukončení adresa zanikne.
# Spuštění z kořene projektu:  powershell -ExecutionPolicy Bypass -File scripts\test-se-zaky.ps1
# Učitel se přihlásí e-mailem a heslem (LOCAL_ACCOUNTS v .env.local) i přes veřejnou adresu – třeba z jiného PC;
# testovací přihlášení funguje jen na notebooku. Žáci se připojí přes QR kód / PIN na veřejné adrese. Ukončení: Ctrl+C (tunel se zavře).

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location (Split-Path -Parent $PSScriptRoot)

if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
  Write-Host 'Chybí program cloudflared. Nainstalujte ho jednou příkazem:' -ForegroundColor Red
  Write-Host '  winget install --id Cloudflare.cloudflared'
  Write-Host 'a otevřete nový terminál.'
  exit 1
}

# Tunel na pozadí; jeho výpis čteme ze souboru, dokud v něm neobjeví veřejná adresa.
$log = Join-Path $env:TEMP 'kvizy-tunel.log'
Remove-Item $log -ErrorAction SilentlyContinue
# --protocol http2: TCP 7844 místo výchozího QUIC (UDP 7844), který sítě blokují častěji. Port 7844 musí být povolený.
$tunnel = Start-Process cloudflared -ArgumentList 'tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', 'http://localhost:3000' `
  -RedirectStandardError $log -WindowStyle Hidden -PassThru
try {
  $url = $null
  for ($i = 0; $i -lt 60 -and -not $url; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-Path $log) { $url = (Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1).Matches.Value }
    if ($tunnel.HasExited) { break }
  }
  if (-not $url) { Write-Host "Tunel se nepodařilo otevřít, podrobnosti v $log" -ForegroundColor Red; exit 1 }
  $env:PUBLIC_URL = $url

  Write-Host ''
  Write-Host "Žáci:    $url  (QR kód na projektoru vede sem)" -ForegroundColor Green
  Write-Host "Učitel:  $url/teacher.html  (přihlášení e-mailem a heslem, i z jiného PC)" -ForegroundColor Green
  Write-Host ''
  node --env-file-if-exists=.env.local server/index.js
} finally {
  if (-not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force }
  Write-Host 'Tunel zavřen – notebook už není z internetu dostupný.'
}
