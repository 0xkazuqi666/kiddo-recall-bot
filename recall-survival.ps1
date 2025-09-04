# Q:\Test\recall-bot\recall-survival.ps1
$ErrorActionPreference = "Stop"

# === Config ===
$API = "https://api.sandbox.competitions.recall.network/api"
$KEY = $env:RECALL_API_KEY
if ([string]::IsNullOrWhiteSpace($KEY)) {
  Write-Error "Missing RECALL_API_KEY in current session"
}

# === Helper ===
function Invoke-Recall {
  param(
    [string]$Path,
    [string]$Method = "GET",
    $Body = $null
  )
  $uri = "$API$Path"
  $headers = @{ Authorization = "Bearer $KEY"; "Content-Type" = "application/json" }
  if ($Body -ne $null) {
    $json = ($Body | ConvertTo-Json -Depth 6)
    return Invoke-RestMethod -Uri $uri -Method $Method -Headers $headers -Body $json -TimeoutSec 45
  } else {
    return Invoke-RestMethod -Uri $uri -Method $Method -Headers $headers -TimeoutSec 30
  }
}

# === Step 1: sanity profile ===
$profile = Invoke-Recall "/agent/profile" "GET" $null | Out-String

# === Step 2: cek saldo USDC di ETH ===
$balances = Invoke-Recall "/agent/balances" "GET" $null
$usdcEth = $balances.balances | Where-Object { $_.tokenAddress -eq "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" -and $_.specificChain -eq "eth" }

if (-not $usdcEth) {
  Write-Output "No USDC on ETH found. Skipping."
  exit 0
}

# minimal 2 USDC biar aman
if ($usdcEth.amount -lt 2) {
  Write-Output "Low USDC balance ($($usdcEth.amount)). Skipping."
  exit 0
}

# === Step 3: trade kecil 1 USDC -> WETH (ETH mainnet) ===
$body = @{
  fromToken        = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" # USDC
  toToken          = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2" # WETH
  amount           = "1"
  reason           = "Daily survival trade"
  fromChain        = "evm"
  fromSpecificChain= "eth"
  toChain          = "evm"
  toSpecificChain  = "eth"
}

# retry sederhana 3x kalau network error
$attempt = 0
$max = 3
$trade = $null
do {
  try {
    $attempt++
    $trade = Invoke-Recall "/trade/execute" "POST" $body
    break
  } catch {
    if ($attempt -ge $max) { throw $_ }
    Start-Sleep -Seconds (3 * $attempt)
  }
} while ($true)

# === Step 4: balances sesudah ===
$after = Invoke-Recall "/agent/balances" "GET" $null

# === Step 5: logging ke file ===
$logDir = Join-Path $PSScriptRoot "logs"
if (-not (Test-Path $logDir)) { New-Item -Path $logDir -ItemType Directory | Out-Null }
$logPath = Join-Path $logDir ("survival-" + (Get-Date -Format "yyyyMMdd") + ".log")

$logObj = [PSCustomObject]@{
  at       = (Get-Date).ToString("s")
  profile  = $profile.Trim()
  before   = $balances
  trade    = $trade
  after    = $after
}
$logObj | ConvertTo-Json -Depth 10 | Out-File -FilePath $logPath -Encoding utf8

Write-Output ("OK " + ($trade.transaction.id))
