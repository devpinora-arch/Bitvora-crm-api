try {
  Write-Host "=== 1. Logging in to Pinora API ==="
  $loginBody = @{ email = "admin@pinora.com"; password = "Admin@12345" } | ConvertTo-Json
  $loginResp = Invoke-RestMethod -Uri "http://localhost:4000/api/v1/auth/login" -Method Post -Body $loginBody -ContentType "application/json"
  $token = if ($loginResp.data) { $loginResp.data.accessToken } else { $loginResp.accessToken }
  $user = if ($loginResp.data) { $loginResp.data.user } else { $loginResp.user }
  Write-Host "Logged in successfully. Token length: $($token.Length), User: $($user.email), Roles: $($user.roles -join ', ')"

  $headers = @{
    "Authorization" = "Bearer $token"
    "Content-Type" = "application/json"
  }

  Write-Host "`n=== 2. Testing GET /searches/config-status ==="
  $statusRaw = Invoke-RestMethod -Uri "http://localhost:4000/api/v1/searches/config-status" -Method Get -Headers $headers
  $statusData = if ($statusRaw.data) { $statusRaw.data } else { $statusRaw }
  Write-Host "Config Status:" ($statusData | ConvertTo-Json -Depth 5)

  if ($statusData.payment.payeeName -ne "Bithaven Technology Solutions") {
    throw "Payee name does not match expected centralized config!"
  }
  if ($statusData.payment.upiConfigured -ne $true) {
    throw "UPI is not reported as configured in centralized config!"
  }
  if ($statusData.google.configured -ne $false) {
    throw "Google Places should be unconfigured (pending credentials)!"
  }

  Write-Host "`n=== 3. Testing POST /searches/discover for PIN 600013 ==="
  $discoverBody = @{
    pincodes = @("600013")
    categoryName = "Healthcare & Clinics"
    keyword = "Dentist"
    allowMockIfUnconfigured = $true
  } | ConvertTo-Json
  $discoverRaw = Invoke-RestMethod -Uri "http://localhost:4000/api/v1/searches/discover" -Method Post -Body $discoverBody -ContentType "application/json" -Headers $headers
  $discoverData = if ($discoverRaw.data) { $discoverRaw.data } else { $discoverRaw }
  Write-Host "Leads Count: $($discoverData.leads.Count)"
  Write-Host "Discovery Metadata: $($discoverData.meta | ConvertTo-Json)"
  if ($discoverData.leads.Count -eq 0) {
    throw "No candidate leads returned from discovery!"
  }

  $cand = $discoverData.leads[0]
  Write-Host "`nCandidate 1:"
  Write-Host "  Name: $($cand.name)"
  Write-Host "  PIN: $($cand.pincode) (Verified: $($cand.pincodeVerified), Match: $($cand.pincodeMatch))"
  Write-Host "  Website: $($cand.websiteUrl) (Status: $($cand.websiteStatus))"
  Write-Host "  Google Place ID: $($cand.googlePlaceId)"
  Write-Host "  Duplicate Flag: $($cand.isDuplicate)"

  Write-Host "`n=== 4. Ingesting Candidate 1 into CRM Leads Table ==="
  $ingestBody = @{
    name = $cand.name
    phone = $cand.phone
    address = $cand.address
    pincode = $cand.pincode
    categoryName = "Healthcare & Clinics"
    googlePlaceId = $cand.googlePlaceId
    rating = $cand.rating
    reviewCount = $cand.reviewCount
    websiteUrl = $cand.websiteUrl
    score = 85
    priority = "HIGH"
    isDemo = $true
    source = "LEAD_FINDER"
  } | ConvertTo-Json
  $ingestRaw = Invoke-RestMethod -Uri "http://localhost:4000/api/v1/leads/ingest" -Method Post -Body $ingestBody -ContentType "application/json" -Headers $headers
  $ingestData = if ($ingestRaw.data) { $ingestRaw.data } else { $ingestRaw }
  Write-Host "Ingest Result:" ($ingestData | ConvertTo-Json)
  Write-Host "Ingested Lead ID: $($ingestData.id), Lead Number: $($ingestData.leadNumber)"

  Write-Host "`n=== 5. Re-running Discovery to Test Duplicate Detection ==="
  $rediscoverRaw = Invoke-RestMethod -Uri "http://localhost:4000/api/v1/searches/discover" -Method Post -Body $discoverBody -ContentType "application/json" -Headers $headers
  $rediscoverData = if ($rediscoverRaw.data) { $rediscoverRaw.data } else { $rediscoverRaw }
  $dupCand = $rediscoverData.leads | Where-Object { $_.googlePlaceId -eq $cand.googlePlaceId }
  Write-Host "Duplicates flagged in rediscovery: $($rediscoverData.duplicateCount)"
  Write-Host "Target Candidate Duplicate Status: $($dupCand.isDuplicate) (Existing Lead Number: $($dupCand.existingLeadNumber))"

  if ($dupCand.isDuplicate -ne $true) {
    throw "Duplicate detection failed! Lead should have been flagged as duplicate."
  }

  Write-Host "`n=== ALL LEAD FINDER & INTEGRATION VERIFICATION CHECKS PASSED SUCCESSFULLY ==="
} catch {
  Write-Error $_.Exception.Message
  if ($_.Exception.Response) {
    $stream = $_.Exception.Response.GetResponseStream()
    $reader = New-Object System.IO.StreamReader($stream)
    Write-Host "Response Body:" $reader.ReadToEnd()
  }
}
