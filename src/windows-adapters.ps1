$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$service = Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Services\ZeroTierOneService' -ErrorAction SilentlyContinue
$tags = @{}
# ZeroTier records the network ID on the virtual driver, even if the user
# renames the adapter. Match that driver instance to the Windows interface.
Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4D36E972-E325-11CE-BFC1-08002BE10318}\*' -ErrorAction SilentlyContinue |
  Where-Object { $_._ZeroTierTapIdentifier -match '^[0-9a-f]{16}$' -and $_.NetCfgInstanceId } |
  ForEach-Object { $tags[$_.NetCfgInstanceId.Trim('{}')] = $_._ZeroTierTapIdentifier }
$adapters = @(Get-NetAdapter -ErrorAction SilentlyContinue |
  Where-Object { $_.InterfaceDescription -like 'ZeroTier Virtual Port*' } |
  ForEach-Object {
    [PSCustomObject]@{
      Name = $_.Name
      InterfaceDescription = $_.InterfaceDescription
      MacAddress = $_.MacAddress
      Up = ($_.Status -eq 'Up')
      NetworkId = $tags[([string]$_.InterfaceGuid).Trim('{}')]
    }
  })
[PSCustomObject]@{ service = $service.ImagePath; adapters = $adapters } | ConvertTo-Json -Compress -Depth 4
